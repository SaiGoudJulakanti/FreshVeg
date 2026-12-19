"""Customer Portal API views: wishlist, cart sync, addresses, notifications, support, reviews, and offers."""

from datetime import timezone
from django.conf import settings
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole, IsAuthenticatedUser
from accounts.validators import normalize_phone, validate_email, validate_phone, validate_pincode
from database.activity import create_admin_notification, create_customer_notification, get_store_settings
from database.mongo import (
    assert_no_mongo_operators,
    get_db,
    serialize_doc,
    to_decimal,
    to_object_id,
    utcnow,
)
from products.views import _enrich_products

SUPPORT_FAQS = [
    {
        "id": "faq-delivery",
        "question": "How fast does FreshVeg deliver orders?",
        "answer": "Orders placed before 5:00 PM are harvested, packed, and dispatched for same-day or next-morning doorstep delivery.",
    },
    {
        "id": "faq-shipping",
        "question": "When is delivery free?",
        "answer": "Delivery is completely FREE on orders of ₹499 or more. Orders below ₹499 carry a standard ₹40 delivery charge.",
    },
    {
        "id": "faq-cancel",
        "question": "Can I cancel an order after placing it?",
        "answer": "Yes! You can cancel eligible orders while they are in Pending, Confirmed, or Processing status directly from My Orders.",
    },
    {
        "id": "faq-coupon",
        "question": "Why did my promo code say minimum order amount or expired?",
        "answer": "Promo codes have live eligibility rules configured by FreshVeg (expiry date, active status, category applicability, or minimum subtotal).",
    },
]


def _as_utc(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


class CustomerWishlistView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def _get_wishlist_response(self, db, user_oid):
        w_doc = db.wishlists.find_one({"user_id": user_oid}) or {}
        prod_oids = [oid for oid in w_doc.get("product_ids", []) if oid]
        if not prod_oids:
            return {"items": [], "product_ids": []}
        prods = list(db.products.find({"_id": {"$in": prod_oids}}))
        prod_map = {str(p["_id"]): p for p in prods}
        ordered_docs = [prod_map[str(oid)] for oid in prod_oids if str(oid) in prod_map]
        enriched = _enrich_products(db, ordered_docs)
        return {
            "items": enriched,
            "product_ids": [p["id"] for p in enriched],
        }

    def get(self, request):
        db = get_db()
        return Response(self._get_wishlist_response(db, request.user.object_id))

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        now = utcnow()
        user_oid = request.user.object_id

        # Bulk merge (e.g. syncing guest wishlist on sign in)
        if isinstance(request.data.get("product_ids"), list):
            incoming = []
            for raw_id in request.data["product_ids"]:
                oid = to_object_id(str(raw_id))
                if oid and db.products.find_one({"_id": oid}, {"_id": 1}):
                    incoming.append(oid)
            if incoming:
                db.wishlists.update_one(
                    {"user_id": user_oid},
                    {
                        "$addToSet": {"product_ids": {"$each": incoming}},
                        "$set": {"updated_at": now},
                        "$setOnInsert": {"created_at": now},
                    },
                    upsert=True,
                )
            res = self._get_wishlist_response(db, user_oid)
            res["message"] = "Wishlist synchronized."
            return Response(res)

        prod_oid = to_object_id(str(request.data.get("product_id", "")))
        if not prod_oid:
            return Response({"error": "Valid product_id is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not db.products.find_one({"_id": prod_oid}, {"_id": 1}):
            return Response({"error": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        action = str(request.data.get("action", "toggle")).strip().lower()
        existing = db.wishlists.find_one({"user_id": user_oid}) or {}
        current_ids = existing.get("product_ids", [])

        if action == "toggle" and prod_oid in current_ids:
            db.wishlists.update_one(
                {"user_id": user_oid},
                {"$pull": {"product_ids": prod_oid}, "$set": {"updated_at": now}},
            )
            res = self._get_wishlist_response(db, user_oid)
            res["wishlisted"] = False
            res["message"] = "Removed from wishlist."
            return Response(res)

        db.wishlists.update_one(
            {"user_id": user_oid},
            {
                "$addToSet": {"product_ids": prod_oid},
                "$set": {"updated_at": now},
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )
        res = self._get_wishlist_response(db, user_oid)
        res["wishlisted"] = True
        res["message"] = "Added to wishlist."
        return Response(res)

    def delete(self, request):
        db = get_db()
        db.wishlists.update_one(
            {"user_id": request.user.object_id},
            {"$set": {"product_ids": [], "updated_at": utcnow()}},
        )
        return Response({"items": [], "product_ids": [], "message": "Wishlist cleared."})


class CustomerWishlistItemView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def delete(self, request, product_id):
        prod_oid = to_object_id(product_id)
        if not prod_oid:
            return Response({"error": "Invalid product ID."}, status=status.HTTP_400_BAD_REQUEST)
        db = get_db()
        db.wishlists.update_one(
            {"user_id": request.user.object_id},
            {"$pull": {"product_ids": prod_oid}, "$set": {"updated_at": utcnow()}},
        )
        return Response({"message": "Removed from wishlist."})


class CustomerCartView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def _hydrate_cart(self, db, raw_items: list) -> tuple[list, list]:
        merged = {}
        for entry in raw_items:
            if not isinstance(entry, dict):
                continue
            oid = to_object_id(str(entry.get("product_id") or entry.get("id") or ""))
            if not oid:
                continue
            try:
                qty = int(entry.get("quantity", 0))
            except (ValueError, TypeError):
                qty = 0
            if qty > 0:
                merged[oid] = merged.get(oid, 0) + qty

        if not merged:
            return [], [], []

        prod_docs = list(db.products.find({"_id": {"$in": list(merged.keys())}}))
        enriched = {p["id"]: p for p in _enrich_products(db, prod_docs)}

        valid_items = []
        stored_items = []
        notices = []

        for oid, req_qty in merged.items():
            pid = str(oid)
            prod = enriched.get(pid)
            if not prod or not prod.get("is_available", False) or int(prod.get("stock_quantity", 0)) <= 0:
                notices.append(f"{prod['name'] if prod else 'An item'} is no longer available and was removed.")
                continue
            avail = int(prod["stock_quantity"])
            final_qty = min(req_qty, avail)
            if final_qty < req_qty:
                notices.append(f"Quantity of {prod['name']} adjusted to available stock ({avail}).")
            stored_items.append({"product_id": oid, "quantity": final_qty})
            valid_items.append(
                {
                    "id": pid,
                    "name": prod["name"],
                    "price": float(prod["price"]),
                    "original_price": prod.get("original_price"),
                    "unit": prod.get("unit", "unit"),
                    "image": prod.get("image", ""),
                    "category_id": prod.get("category_id", ""),
                    "category_name": prod.get("category_name", ""),
                    "stock_quantity": avail,
                    "is_available": bool(prod.get("is_available", True)),
                    "quantity": final_qty,
                }
            )
        return valid_items, stored_items, notices

    def get(self, request):
        db = get_db()
        cart_doc = db.carts.find_one({"user_id": request.user.object_id}) or {}
        valid_items, stored_items, notices = self._hydrate_cart(db, cart_doc.get("items", []))
        if notices and cart_doc:
            db.carts.update_one(
                {"user_id": request.user.object_id},
                {"$set": {"items": stored_items, "updated_at": utcnow()}},
            )
        return Response({"items": valid_items, "notices": notices})

    def put(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        raw_items = request.data.get("items", [])
        if not isinstance(raw_items, list):
            return Response({"error": "items must be a list."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        valid_items, stored_items, notices = self._hydrate_cart(db, raw_items)
        now = utcnow()
        db.carts.update_one(
            {"user_id": request.user.object_id},
            {
                "$set": {"items": stored_items, "updated_at": now},
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )
        return Response({"items": valid_items, "notices": notices})

    def delete(self, request):
        db = get_db()
        db.carts.update_one(
            {"user_id": request.user.object_id},
            {"$set": {"items": [], "updated_at": utcnow()}},
        )
        return Response({"items": [], "notices": []})


class CustomerAddressListCreateView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        db = get_db()
        user_oid = request.user.object_id
        docs = list(
            db.customer_addresses.find({"user_id": user_oid}).sort([("is_default", -1), ("created_at", -1)])
        )
        # Seed initial saved address cleanly from customer profile if none exist yet
        if not docs:
            cust = db.customers.find_one({"user_id": user_oid})
            user_doc = db.users.find_one({"_id": user_oid}) or {}
            if cust and cust.get("address") and cust.get("city") and cust.get("pincode"):
                now = utcnow()
                seed_addr = {
                    "user_id": user_oid,
                    "label": "Home",
                    "full_name": user_doc.get("full_name", "Customer"),
                    "phone": user_doc.get("phone", ""),
                    "address": cust.get("address", ""),
                    "city": cust.get("city", ""),
                    "state": cust.get("state", ""),
                    "pincode": cust.get("pincode", ""),
                    "is_default": True,
                    "created_at": now,
                    "updated_at": now,
                }
                res = db.customer_addresses.insert_one(seed_addr)
                seed_addr["_id"] = res.inserted_id
                docs = [seed_addr]
        return Response({"addresses": [serialize_doc(a) for a in docs]})

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        label = str(request.data.get("label", "Home")).strip() or "Home"
        full_name = str(request.data.get("full_name", "")).strip()
        phone_raw = str(request.data.get("phone", "")).strip()
        address = str(request.data.get("address", "")).strip()
        city = str(request.data.get("city", "")).strip()
        state = str(request.data.get("state", "")).strip()
        pincode = str(request.data.get("pincode", "")).strip()
        is_default = bool(request.data.get("is_default", False))

        if len(full_name) < 2:
            return Response({"error": "Recipient name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_phone(phone_raw):
            return Response({"error": "Valid 10-digit mobile number is required."}, status=status.HTTP_400_BAD_REQUEST)
        if len(address) < 5:
            return Response({"error": "Complete delivery address is required."}, status=status.HTTP_400_BAD_REQUEST)
        if len(city) < 2 or len(state) < 2:
            return Response({"error": "City and state are required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_pincode(pincode):
            return Response({"error": "Valid 6-digit PIN code is required."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        user_oid = request.user.object_id
        now = utcnow()

        if db.customer_addresses.count_documents({"user_id": user_oid}) == 0:
            is_default = True
        if is_default:
            db.customer_addresses.update_many(
                {"user_id": user_oid},
                {"$set": {"is_default": False}},
            )
            db.customers.update_one(
                {"user_id": user_oid},
                {
                    "$set": {"address": address, "city": city, "state": state, "pincode": pincode},
                    "$setOnInsert": {"created_at": now},
                },
                upsert=True,
            )

        doc = {
            "user_id": user_oid,
            "label": label,
            "full_name": full_name,
            "phone": normalize_phone(phone_raw),
            "address": address,
            "city": city,
            "state": state,
            "pincode": pincode,
            "is_default": is_default,
            "created_at": now,
            "updated_at": now,
        }
        res = db.customer_addresses.insert_one(doc)
        doc["_id"] = res.inserted_id
        return Response(
            {"message": "Delivery address saved.", "address": serialize_doc(doc)},
            status=status.HTTP_201_CREATED,
        )


class CustomerAddressDetailView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def put(self, request, addr_id):
        addr_oid = to_object_id(addr_id)
        if not addr_oid:
            return Response({"error": "Invalid address ID."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.customer_addresses.find_one(
            {"_id": addr_oid, "user_id": request.user.object_id}
        )
        if not existing:
            return Response({"error": "Address not found."}, status=status.HTTP_404_NOT_FOUND)

        label = str(request.data.get("label", existing.get("label", "Home"))).strip() or "Home"
        full_name = str(request.data.get("full_name", existing.get("full_name", ""))).strip()
        phone_raw = str(request.data.get("phone", existing.get("phone", ""))).strip()
        address = str(request.data.get("address", existing.get("address", ""))).strip()
        city = str(request.data.get("city", existing.get("city", ""))).strip()
        state = str(request.data.get("state", existing.get("state", ""))).strip()
        pincode = str(request.data.get("pincode", existing.get("pincode", ""))).strip()
        is_default = bool(request.data.get("is_default", existing.get("is_default", False)))

        if len(full_name) < 2:
            return Response({"error": "Recipient name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_phone(phone_raw):
            return Response({"error": "Valid 10-digit mobile number is required."}, status=status.HTTP_400_BAD_REQUEST)
        if len(address) < 5 or len(city) < 2 or len(state) < 2:
            return Response({"error": "Complete address, city, and state are required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_pincode(pincode):
            return Response({"error": "Valid 6-digit PIN code is required."}, status=status.HTTP_400_BAD_REQUEST)

        now = utcnow()
        if is_default:
            db.customer_addresses.update_many(
                {"user_id": request.user.object_id},
                {"$set": {"is_default": False}},
            )
            db.customers.update_one(
                {"user_id": request.user.object_id},
                {
                    "$set": {"address": address, "city": city, "state": state, "pincode": pincode},
                    "$setOnInsert": {"created_at": now},
                },
                upsert=True,
            )

        db.customer_addresses.update_one(
            {"_id": addr_oid, "user_id": request.user.object_id},
            {
                "$set": {
                    "label": label,
                    "full_name": full_name,
                    "phone": normalize_phone(phone_raw),
                    "address": address,
                    "city": city,
                    "state": state,
                    "pincode": pincode,
                    "is_default": is_default,
                    "updated_at": now,
                }
            },
        )
        updated = db.customer_addresses.find_one({"_id": addr_oid})
        return Response({"message": "Address updated.", "address": serialize_doc(updated)})

    def delete(self, request, addr_id):
        addr_oid = to_object_id(addr_id)
        if not addr_oid:
            return Response({"error": "Invalid address ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        res = db.customer_addresses.delete_one(
            {"_id": addr_oid, "user_id": request.user.object_id}
        )
        if res.deleted_count == 0:
            return Response({"error": "Address not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"message": "Address removed."})


class CustomerNotificationListView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        db = get_db()
        unread_only = request.query_params.get("unread_only") == "true"
        query = {"customer_id": request.user.object_id}
        if unread_only:
            query["is_read"] = False
        docs = list(db.customer_notifications.find(query).sort("created_at", -1).limit(50))
        unread_count = db.customer_notifications.count_documents(
            {"customer_id": request.user.object_id, "is_read": False}
        )
        return Response(
            {
                "notifications": [serialize_doc(n) for n in docs],
                "unread_count": unread_count,
            }
        )


class CustomerNotificationReadView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def patch(self, request, notification_id):
        n_oid = to_object_id(notification_id)
        if not n_oid:
            return Response({"error": "Invalid notification ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        res = db.customer_notifications.update_one(
            {"_id": n_oid, "customer_id": request.user.object_id},
            {"$set": {"is_read": True, "read_at": utcnow()}},
        )
        if res.matched_count == 0:
            return Response({"error": "Notification not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"message": "Notification marked as read."})


class CustomerNotificationReadAllView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def post(self, request):
        db = get_db()
        db.customer_notifications.update_many(
            {"customer_id": request.user.object_id, "is_read": False},
            {"$set": {"is_read": True, "read_at": utcnow()}},
        )
        return Response({"message": "All notifications marked as read."})


class CustomerSupportView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        db = get_db()
        tickets = []
        if getattr(request.user, "is_authenticated", False):
            docs = list(
                db.support_requests.find({"customer_id": request.user.object_id}).sort("created_at", -1).limit(30)
            )
            tickets = [serialize_doc(t) for t in docs]

        cfg = get_store_settings(db)
        return Response(
            {
                "faqs": SUPPORT_FAQS,
                "contact_info": {
                    "business_email": cfg["support_email"],
                    "business_phone": cfg["support_phone"],
                    "business_address": cfg["business_address"],
                },
                "tickets": tickets,
            }
        )

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        is_auth = bool(getattr(request.user, "is_authenticated", False))
        name = str(request.data.get("name", getattr(request.user, "full_name", "") if is_auth else "")).strip()
        email = str(request.data.get("email", getattr(request.user, "email", "") if is_auth else "")).strip().lower()
        phone = str(request.data.get("phone", getattr(request.user, "phone", "") if is_auth else "")).strip()
        subject = str(request.data.get("subject", "")).strip()
        order_number = str(request.data.get("order_number", "")).strip().upper()
        message = str(request.data.get("message", "")).strip()

        if len(name) < 2:
            return Response({"error": "Name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_email(email):
            return Response({"error": "Valid email address is required."}, status=status.HTTP_400_BAD_REQUEST)
        if phone and not validate_phone(phone):
            return Response({"error": "Enter a valid 10-digit phone number."}, status=status.HTTP_400_BAD_REQUEST)
        if len(subject) < 3:
            return Response({"error": "Subject must be at least 3 characters."}, status=status.HTTP_400_BAD_REQUEST)
        if len(message) < 10:
            return Response({"error": "Please describe your issue in at least 10 characters."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        if order_number and is_auth:
            owned_order = db.orders.find_one(
                {"order_number": order_number, "customer_id": request.user.object_id},
                {"_id": 1},
            )
            if not owned_order:
                return Response(
                    {"error": f"Order '{order_number}' was not found under your account."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        now = utcnow()
        doc = {
            "customer_id": request.user.object_id if is_auth else None,
            "name": name,
            "email": email,
            "phone": normalize_phone(phone) if phone else "",
            "subject": subject,
            "order_number": order_number,
            "message": message,
            "status": "Open",
            "created_at": now,
            "updated_at": now,
        }
        res = db.support_requests.insert_one(doc)
        doc["_id"] = res.inserted_id

        create_admin_notification(
            "new_customer",
            f"Support request: {subject}",
            f"{name} ({email}) submitted a support request" + (f" for order {order_number}." if order_number else "."),
            link="/admin",
            related_id=str(doc["_id"]),
            db=db,
        )
        if is_auth:
            create_customer_notification(
                request.user.object_id,
                "account_update",
                "Support request received",
                f"Your ticket '{subject}' is Open. We will respond via email.",
                link="/support",
                related_id=str(doc["_id"]),
                db=db,
            )

        return Response(
            {
                "message": "Your support request has been submitted.",
                "ticket": serialize_doc(doc),
            },
            status=status.HTTP_201_CREATED,
        )


class ProductReviewListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticatedUser()]
        return [AllowAny()]

    def get(self, request, product_id):
        prod_oid = to_object_id(product_id)
        if not prod_oid:
            return Response({"error": "Invalid product ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        if not db.products.find_one({"_id": prod_oid}, {"_id": 1}):
            return Response({"error": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        review_docs = list(
            db.product_reviews.find({"product_id": prod_oid, "is_visible": {"$ne": False}}).sort("created_at", -1)
        )
        total_reviews = len(review_docs)
        avg_rating = (
            round(sum(int(r.get("rating", 0)) for r in review_docs) / total_reviews, 1)
            if total_reviews > 0
            else 0.0
        )

        can_review = False
        my_review = None
        if getattr(request.user, "is_authenticated", False):
            purchased = db.orders.find_one(
                {
                    "customer_id": request.user.object_id,
                    "order_status": {"$ne": "Cancelled"},
                    "items.product_id": prod_oid,
                },
                {"_id": 1},
            )
            can_review = bool(purchased)
            mine = next((r for r in review_docs if r.get("customer_id") == request.user.object_id), None)
            if mine:
                my_review = serialize_doc(mine)

        return Response(
            {
                "reviews": [serialize_doc(r) for r in review_docs],
                "average_rating": avg_rating,
                "review_count": total_reviews,
                "can_review": can_review,
                "my_review": my_review,
            }
        )

    def post(self, request, product_id):
        prod_oid = to_object_id(product_id)
        if not prod_oid:
            return Response({"error": "Invalid product ID."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        prod = db.products.find_one({"_id": prod_oid})
        if not prod:
            return Response({"error": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        # Only verified purchasers can review this product (and never on behalf of another user)
        if request.data.get("customer_id") and str(request.data.get("customer_id")) != request.user.id:
            return Response(
                {"error": "You cannot submit reviews on behalf of another customer."},
                status=status.HTTP_403_FORBIDDEN,
            )

        purchased = db.orders.find_one(
            {
                "customer_id": request.user.object_id,
                "order_status": {"$ne": "Cancelled"},
                "items.product_id": prod_oid,
            },
            {"_id": 1},
        )
        if not purchased:
            return Response(
                {"error": "Only customers who have purchased this product can submit a review."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            rating = int(request.data.get("rating", 0))
            if rating < 1 or rating > 5:
                raise ValueError()
        except (ValueError, TypeError):
            return Response(
                {"error": "Rating must be a whole number from 1 to 5."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        comment = str(request.data.get("comment", "")).strip()
        if len(comment) < 3 or len(comment) > 1000:
            return Response(
                {"error": "Review comment must be between 3 and 1000 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = utcnow()
        db.product_reviews.update_one(
            {"product_id": prod_oid, "customer_id": request.user.object_id},
            {
                "$set": {
                    "customer_name": request.user.full_name or request.user.username or "Verified Buyer",
                    "rating": rating,
                    "comment": comment,
                    "verified_purchase": True,
                    "updated_at": now,
                },
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )
        saved = db.product_reviews.find_one(
            {"product_id": prod_oid, "customer_id": request.user.object_id}
        )
        return Response(
            {"message": "Review saved successfully.", "review": serialize_doc(saved)},
            status=status.HTTP_201_CREATED,
        )


class PublicOffersView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        db = get_db()
        now = utcnow()

        # Strictly active, non-expired, non-exhausted coupons
        coupon_docs = list(db.coupons.find({"is_active": True}).sort("created_at", -1))
        categories = {str(c["_id"]): c["name"] for c in db.categories.find({}, {"name": 1})}
        valid_coupons = []
        for c in coupon_docs:
            exp = _as_utc(c.get("expires_at"))
            if exp and exp <= now:
                continue
            limit = c.get("usage_limit")
            used = int(c.get("used_count", 0))
            if limit is not None and used >= int(limit):
                continue
            item = serialize_doc(c)
            item["category_name"] = categories.get(item.get("category_id", ""), "All Categories")
            valid_coupons.append(item)

        # Active discounted / featured deal products (only in active categories)
        active_cat_ids = [
            c["_id"] for c in db.categories.find({"is_active": True}, {"_id": 1})
        ]
        deal_docs = list(
            db.products.find(
                {
                    "is_available": True,
                    "stock_quantity": {"$gt": 0},
                    "category_id": {"$in": active_cat_ids},
                    "$or": [
                        {"offer_badge": {"$exists": True, "$ne": ""}},
                        {"$expr": {"$gt": [{"$ifNull": ["$original_price", 0]}, "$price"]}},
                    ],
                }
            ).sort("popularity", -1).limit(24)
        )
        discounted_products = _enrich_products(db, deal_docs)

        return Response(
            {
                "coupons": valid_coupons,
                "discounted_products": discounted_products,
            }
        )


class AdminReviewListView(APIView):
    """Admin review moderation listing with search and rating filter."""

    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        rating_filter = request.query_params.get("rating")
        search = str(request.query_params.get("search", "")).strip().lower()

        query = {}
        if rating_filter and rating_filter.isdigit():
            query["rating"] = int(rating_filter)

        docs = list(db.product_reviews.find(query).sort("created_at", -1).limit(200))
        prod_oids = list({d.get("product_id") for d in docs if d.get("product_id")})
        products_map = {
            str(p["_id"]): p
            for p in db.products.find({"_id": {"$in": prod_oids}}, {"name": 1, "image": 1})
        }

        reviews = []
        for r in docs:
            item = serialize_doc(r)
            prod = products_map.get(item.get("product_id", ""), {})
            item["product_name"] = prod.get("name", "Product")
            item["product_image"] = prod.get("image", "")
            item["is_visible"] = bool(r.get("is_visible", True))
            if search:
                haystack = f"{item['product_name']} {item.get('customer_name', '')} {item.get('comment', '')}".lower()
                if search not in haystack:
                    continue
            reviews.append(item)

        return Response({"reviews": reviews, "total": len(reviews)})


class AdminReviewDetailView(APIView):
    """Admin hide/show, reply to, or delete customer reviews."""

    permission_classes = [IsAdminRole]

    def patch(self, request, review_id):
        rev_oid = to_object_id(review_id)
        if not rev_oid:
            return Response({"error": "Invalid review ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.product_reviews.find_one({"_id": rev_oid})
        if not existing:
            return Response({"error": "Review not found."}, status=status.HTTP_404_NOT_FOUND)

        updates = {"updated_at": utcnow()}
        if "is_visible" in request.data:
            updates["is_visible"] = bool(request.data.get("is_visible"))
        if "admin_reply" in request.data:
            updates["admin_reply"] = str(request.data.get("admin_reply", "")).strip()

        db.product_reviews.update_one({"_id": rev_oid}, {"$set": updates})
        updated = db.product_reviews.find_one({"_id": rev_oid})
        return Response({"message": "Review updated successfully.", "review": serialize_doc(updated)})

    def delete(self, request, review_id):
        rev_oid = to_object_id(review_id)
        if not rev_oid:
            return Response({"error": "Invalid review ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        res = db.product_reviews.delete_one({"_id": rev_oid})
        if res.deleted_count == 0:
            return Response({"error": "Review not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"message": "Review deleted successfully."})


class PublicStoreSettingsView(APIView):
    """Expose non-sensitive delivery thresholds and support details cleanly."""

    permission_classes = [AllowAny]

    def get(self, request):
        cfg = get_store_settings()
        return Response(
            {
                "settings": {
                    "free_delivery_threshold": cfg["free_delivery_threshold"],
                    "standard_delivery_charge": cfg["standard_delivery_charge"],
                    "support_email": cfg["support_email"],
                    "support_phone": cfg["support_phone"],
                    "business_address": cfg["business_address"],
                }
            }
        )


class AdminSettingsView(APIView):
    """Admin-only view and update of MongoDB store_settings preferences."""

    permission_classes = [IsAdminRole]

    def get(self, request):
        return Response({"settings": get_store_settings()})

    def put(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        current = get_store_settings(db)

        try:
            free_thresh = float(request.data.get("free_delivery_threshold", current["free_delivery_threshold"]))
            std_charge = float(request.data.get("standard_delivery_charge", current["standard_delivery_charge"]))
            low_stock = int(request.data.get("low_stock_threshold", current["low_stock_threshold"]))
            if free_thresh < 0 or std_charge < 0 or low_stock < 1 or low_stock > 500:
                raise ValueError()
        except (ValueError, TypeError):
            return Response(
                {"error": "Delivery fees must be >= 0 and low-stock threshold must be 1–500."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        support_email = str(request.data.get("support_email", current["support_email"])).strip().lower()
        support_phone = str(request.data.get("support_phone", current["support_phone"])).strip()
        business_address = str(request.data.get("business_address", current["business_address"])).strip()
        if not validate_email(support_email):
            return Response({"error": "Enter a valid support email address."}, status=status.HTTP_400_BAD_REQUEST)
        if len(business_address) < 5:
            return Response({"error": "Enter a complete dispatch hub address."}, status=status.HTTP_400_BAD_REQUEST)

        db.store_settings.update_one(
            {"_id": "default"},
            {
                "$set": {
                    "free_delivery_threshold": round(free_thresh, 2),
                    "standard_delivery_charge": round(std_charge, 2),
                    "low_stock_threshold": low_stock,
                    "support_email": support_email,
                    "support_phone": support_phone,
                    "business_address": business_address,
                    "email_alerts_enabled": bool(
                        request.data.get("email_alerts_enabled", current["email_alerts_enabled"])
                    ),
                    "low_stock_alerts_enabled": bool(
                        request.data.get("low_stock_alerts_enabled", current["low_stock_alerts_enabled"])
                    ),
                    "updated_at": utcnow(),
                }
            },
            upsert=True,
        )

        return Response(
            {
                "message": "Store settings updated successfully.",
                "settings": get_store_settings(db),
            }
        )
