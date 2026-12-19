"""Order creation, listing, status updates, cancellation, and admin analytics views."""

import math
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole, IsAuthenticatedUser
from accounts.validators import (
    normalize_phone,
    validate_email,
    validate_phone,
    validate_pincode,
)
from database.activity import (
    create_admin_notification,
    create_customer_notification,
    get_store_settings,
    record_stock_change,
)
from database.mongo import (
    assert_no_mongo_operators,
    decimal_to_float,
    escape_regex,
    get_db,
    serialize_doc,
    to_decimal,
    to_decimal128,
    to_object_id,
    utcnow,
)
from orders.coupons_utils import evaluate_coupon

ORDER_STATUSES = [
    "Pending",
    "Confirmed",
    "Processing",
    "Packed",
    "Shipped",
    "Out for Delivery",
    "Delivered",
    "Cancelled",
]

CANCELLABLE_STATUSES = {"Pending", "Confirmed", "Processing"}
ALLOWED_PAYMENT_METHODS = {"COD", "ONLINE_SIMULATED"}


def _generate_order_number() -> str:
    date_part = utcnow().strftime("%Y%m%d")
    rand_part = secrets.token_hex(3).upper()
    return f"FV-{date_part}-{rand_part}"


def _release_coupon_usage(db, order_doc: dict):
    promo_code = str(order_doc.get("promo_code", "")).strip().upper()
    if promo_code:
        db.coupons.update_one(
            {"code": promo_code, "used_count": {"$gt": 0}},
            {"$inc": {"used_count": -1}, "$set": {"updated_at": utcnow()}},
        )


def _restore_order_stock(db, order_doc: dict, reason: str = "order_cancelled", actor: str = "system"):
    now = utcnow()
    for item in order_doc.get("items", []):
        prod_oid = item.get("product_id")
        qty = int(item.get("quantity", 0))
        if prod_oid and qty > 0:
            prev_prod = db.products.find_one({"_id": prod_oid})
            prev_qty = int(prev_prod.get("stock_quantity", 0)) if prev_prod else 0
            updated_prod = db.products.find_one_and_update(
                {"_id": prod_oid},
                {
                    "$inc": {"stock_quantity": qty},
                    "$set": {"updated_at": now},
                },
                return_document=ReturnDocument.AFTER,
            )
            if updated_prod:
                record_stock_change(
                    updated_prod,
                    prev_qty,
                    int(updated_prod.get("stock_quantity", prev_qty + qty)),
                    f"{reason} ({order_doc.get('order_number', '')})".strip(),
                    actor=actor,
                    db=db,
                )


def _enrich_orders(db, orders: list[dict]) -> list[dict]:
    cust_ids = list({o.get("customer_id") for o in orders if o.get("customer_id")})
    users = {
        str(u["_id"]): u
        for u in db.users.find(
            {"_id": {"$in": cust_ids}},
            {"full_name": 1, "email": 1, "username": 1, "phone": 1},
        )
    }
    enriched = []
    for o in orders:
        item = serialize_doc(o)
        u = users.get(item.get("customer_id", ""), {})
        item["customer_name"] = u.get("full_name") or item.get("delivery_address", {}).get("full_name", "Customer")
        item["customer_email"] = u.get("email") or item.get("delivery_address", {}).get("email", "")
        item["customer_username"] = u.get("username", "")
        enriched.append(item)
    return enriched


class OrderListCreateView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        db = get_db()
        params = request.query_params
        query = {}

        if not request.user.is_admin:
            query["customer_id"] = request.user.object_id
        else:
            status_filter = str(params.get("status", "")).strip()
            if status_filter and status_filter != "All":
                query["order_status"] = status_filter

            search = str(params.get("search", "")).strip()
            if search:
                safe_q = escape_regex(search)
                matching_users = list(
                    db.users.find(
                        {
                            "$or": [
                                {"full_name": {"$regex": safe_q, "$options": "i"}},
                                {"email": {"$regex": safe_q, "$options": "i"}},
                            ]
                        },
                        {"_id": 1},
                    )
                )
                user_oids = [u["_id"] for u in matching_users]
                query["$or"] = [
                    {"order_number": {"$regex": safe_q, "$options": "i"}},
                    {"delivery_address.full_name": {"$regex": safe_q, "$options": "i"}},
                    {"delivery_address.phone": {"$regex": safe_q, "$options": "i"}},
                    {"customer_id": {"$in": user_oids}},
                ]

        start_str = str(params.get("start_date", "")).strip()
        end_str = str(params.get("end_date", "")).strip()
        date_query = {}
        try:
            if start_str:
                date_query["$gte"] = datetime.strptime(start_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            if end_str:
                date_query["$lte"] = datetime.strptime(end_str, "%Y-%m-%d").replace(
                    hour=23, minute=59, second=59, microsecond=999999, tzinfo=timezone.utc
                )
        except ValueError:
            return Response(
                {"error": "Invalid date format. Use YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if date_query:
            query["created_at"] = date_query

        try:
            page = max(1, int(params.get("page", 1)))
            page_size = min(100, max(1, int(params.get("page_size", 20))))
        except ValueError:
            page, page_size = 1, 20

        total = db.orders.count_documents(query)
        total_pages = max(1, math.ceil(total / page_size))
        if page > total_pages:
            page = total_pages
        skip = (page - 1) * page_size

        docs = list(db.orders.find(query).sort("created_at", -1).skip(skip).limit(page_size))
        return Response(
            {
                "orders": _enrich_orders(db, docs),
                "total": total,
                "page": page,
                "page_size": page_size,
                "total_pages": total_pages,
            }
        )

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()

        # Idempotency check to prevent duplicate submissions
        idempotency_key = str(request.data.get("idempotency_key", "")).strip()
        if idempotency_key:
            existing_order = db.orders.find_one(
                {
                    "idempotency_key": idempotency_key,
                    "customer_id": request.user.object_id,
                }
            )
            if existing_order:
                return Response(
                    {
                        "message": "Order already placed.",
                        "order": _enrich_orders(db, [existing_order])[0],
                    },
                    status=status.HTTP_200_OK,
                )

        items_input = request.data.get("items")
        if not isinstance(items_input, list) or len(items_input) == 0:
            return Response(
                {"error": "Your cart is empty. Add products before placing an order."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Validate delivery address
        addr_in = request.data.get("delivery_address") or {}
        if not isinstance(addr_in, dict):
            return Response(
                {"error": "Valid delivery address object is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        full_name = str(addr_in.get("full_name", "")).strip()
        phone_raw = str(addr_in.get("phone", "")).strip()
        email = str(addr_in.get("email", "")).strip().lower()
        address = str(addr_in.get("address", "")).strip()
        city = str(addr_in.get("city", "")).strip()
        state = str(addr_in.get("state", "")).strip()
        pincode = str(addr_in.get("pincode", "")).strip()

        if len(full_name) < 2:
            return Response({"error": "Recipient full name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_phone(phone_raw):
            return Response({"error": "Valid 10-digit mobile number is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_email(email):
            return Response({"error": "Valid email address is required."}, status=status.HTTP_400_BAD_REQUEST)
        if len(address) < 5:
            return Response({"error": "Complete delivery address is required."}, status=status.HTTP_400_BAD_REQUEST)
        if len(city) < 2 or len(state) < 2:
            return Response({"error": "City and state are required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_pincode(pincode):
            return Response({"error": "Valid 6-digit PIN code is required."}, status=status.HTTP_400_BAD_REQUEST)

        payment_method = str(request.data.get("payment_method", "COD")).strip().upper()
        if payment_method not in ALLOWED_PAYMENT_METHODS:
            return Response(
                {"error": "Payment method must be COD or ONLINE_SIMULATED."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Merge duplicate product IDs in payload
        merged_quantities: dict = {}
        for entry in items_input:
            if not isinstance(entry, dict):
                return Response({"error": "Invalid order item format."}, status=status.HTTP_400_BAD_REQUEST)
            prod_oid = to_object_id(str(entry.get("product_id", "")))
            if not prod_oid:
                return Response({"error": "Invalid product ID in cart."}, status=status.HTTP_400_BAD_REQUEST)
            try:
                qty = int(entry.get("quantity", 0))
                if qty <= 0 or qty > 100:
                    raise ValueError()
            except (ValueError, TypeError):
                return Response(
                    {"error": "Item quantity must be between 1 and 100."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            merged_quantities[prod_oid] = merged_quantities.get(prod_oid, 0) + qty

        # Atomically validate & decrement stock on MongoDB
        decremented = []
        order_items = []
        subtotal = Decimal("0.00")
        now = utcnow()

        try:
            for prod_oid, qty in merged_quantities.items():
                prod_doc = db.products.find_one({"_id": prod_oid})
                if not prod_doc:
                    raise ValueError("One or more products in your cart no longer exist.")
                if not prod_doc.get("is_available", True):
                    raise ValueError(f"'{prod_doc['name']}' is currently unavailable.")

                updated_prod = db.products.find_one_and_update(
                    {
                        "_id": prod_oid,
                        "is_available": True,
                        "stock_quantity": {"$gte": qty},
                    },
                    {
                        "$inc": {"stock_quantity": -qty, "popularity": qty},
                        "$set": {"updated_at": now},
                    },
                    return_document=ReturnDocument.AFTER,
                )
                if not updated_prod:
                    avail = prod_doc.get("stock_quantity", 0)
                    raise ValueError(
                        f"Insufficient stock for '{prod_doc['name']}'. Only {avail} left."
                    )

                decremented.append((prod_oid, qty, prod_doc, updated_prod))
                unit_price = to_decimal(updated_prod["price"])
                line_total = (unit_price * qty).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                subtotal += line_total

                order_items.append(
                    {
                        "product_id": prod_oid,
                        "category_id": updated_prod.get("category_id"),
                        "name": updated_prod["name"],
                        "image": updated_prod.get("image", ""),
                        "unit": updated_prod.get("unit", "unit"),
                        "unit_price": to_decimal128(unit_price),
                        "quantity": qty,
                        "line_total": to_decimal128(line_total),
                    }
                )
        except ValueError as exc:
            # Rollback any already-decremented stock
            for rollback_oid, rollback_qty, _, _ in decremented:
                db.products.update_one(
                    {"_id": rollback_oid},
                    {"$inc": {"stock_quantity": rollback_qty, "popularity": -rollback_qty}},
                )
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        # Authoritative server-side pricing calculations
        store_cfg = get_store_settings(db)
        free_thresh = Decimal(str(store_cfg["free_delivery_threshold"]))
        std_charge = Decimal(str(store_cfg["standard_delivery_charge"]))
        delivery_charge = Decimal("0.00") if subtotal >= free_thresh else std_charge
        promo_code = str(request.data.get("promo_code", "")).strip().upper()

        discount = Decimal("0.00")
        applied_coupon = None
        claimed_coupon_id = None
        if promo_code:
            try:
                discount, applied_coupon = evaluate_coupon(
                    db,
                    promo_code,
                    subtotal,
                    customer_id=request.user.object_id,
                    items=order_items,
                )
                if applied_coupon and applied_coupon.get("_id"):
                    claimed = db.coupons.find_one_and_update(
                        {
                            "_id": applied_coupon["_id"],
                            "is_active": True,
                            "$expr": {
                                "$or": [
                                    {"$eq": ["$usage_limit", None]},
                                    {"$lt": [{"$ifNull": ["$used_count", 0]}, "$usage_limit"]},
                                ]
                            },
                        },
                        {"$inc": {"used_count": 1}, "$set": {"updated_at": now}},
                        return_document=ReturnDocument.AFTER,
                    )
                    if not claimed:
                        raise ValueError(
                            f"Coupon '{promo_code}' has reached its usage limit or is inactive."
                        )
                    claimed_coupon_id = applied_coupon["_id"]
            except ValueError as exc:
                for rollback_oid, rollback_qty, _, _ in decremented:
                    db.products.update_one(
                        {"_id": rollback_oid},
                        {"$inc": {"stock_quantity": rollback_qty, "popularity": -rollback_qty}},
                    )
                return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        elif subtotal >= Decimal("1000.00"):
            discount = Decimal("50.00")

        total_amount = max(Decimal("0.00"), subtotal + delivery_charge - discount).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )

        is_simulated_online = payment_method == "ONLINE_SIMULATED"
        order_number = _generate_order_number()
        order_doc = {
            "order_number": order_number,
            "customer_id": request.user.object_id,
            "items": order_items,
            "subtotal": to_decimal128(subtotal),
            "delivery_charge": to_decimal128(delivery_charge),
            "discount": to_decimal128(discount),
            "promo_code": promo_code,
            "total_amount": to_decimal128(total_amount),
            "payment_method": payment_method,
            "payment_status": "PAID" if is_simulated_online else "PENDING",
            "order_status": "Confirmed" if is_simulated_online else "Pending",
            "delivery_status": "Awaiting Dispatch",
            "delivery_address": {
                "full_name": full_name,
                "phone": normalize_phone(phone_raw),
                "email": email,
                "address": address,
                "city": city,
                "state": state,
                "pincode": pincode,
            },
            "created_at": now,
            "updated_at": now,
        }
        if idempotency_key:
            order_doc["idempotency_key"] = idempotency_key

        try:
            res = db.orders.insert_one(order_doc)
        except DuplicateKeyError:
            # Concurrent duplicate submission with same idempotency_key
            for rollback_oid, rollback_qty, _, _ in decremented:
                db.products.update_one(
                    {"_id": rollback_oid},
                    {"$inc": {"stock_quantity": rollback_qty, "popularity": -rollback_qty}},
                )
            if claimed_coupon_id:
                db.coupons.update_one(
                    {"_id": claimed_coupon_id, "used_count": {"$gt": 0}},
                    {"$inc": {"used_count": -1}},
                )
            existing = db.orders.find_one({"idempotency_key": idempotency_key})
            return Response(
                {"message": "Order already placed.", "order": _enrich_orders(db, [existing])[0]},
                status=status.HTTP_200_OK,
            )

        order_doc["_id"] = res.inserted_id

        actor_label = request.user.email or request.user.username or "customer"
        for _, qty, prev_doc, updated_doc in decremented:
            prev_qty = int(prev_doc.get("stock_quantity", 0))
            new_qty = int(updated_doc.get("stock_quantity", max(0, prev_qty - qty)))
            record_stock_change(
                updated_doc,
                prev_qty,
                new_qty,
                f"order_placed ({order_number})",
                actor=actor_label,
                db=db,
            )
            if new_qty == 0:
                create_admin_notification(
                    "out_of_stock",
                    f"Out of stock: {updated_doc['name']}",
                    f"{updated_doc['name']} ran out of stock after order {order_number}.",
                    link="/admin/inventory",
                    related_id=str(updated_doc["_id"]),
                    db=db,
                )
            elif new_qty <= 10 and prev_qty > 10:
                create_admin_notification(
                    "low_stock",
                    f"Low stock alert: {updated_doc['name']}",
                    f"{updated_doc['name']} dropped to {new_qty} {updated_doc.get('unit', 'units')} left.",
                    link="/admin/inventory",
                    related_id=str(updated_doc["_id"]),
                    db=db,
                )

        create_admin_notification(
            "new_order",
            f"New order {order_number}",
            f"{full_name} placed order {order_number} for ₹{float(total_amount):.2f} ({payment_method}).",
            link="/admin/orders",
            related_id=str(order_doc["_id"]),
            db=db,
        )
        if is_simulated_online:
            create_admin_notification(
                "payment_update",
                f"Payment received for {order_number}",
                f"Online payment of ₹{float(total_amount):.2f} marked PAID for {order_number}.",
                link="/admin/orders",
                related_id=str(order_doc["_id"]),
                db=db,
            )

        create_customer_notification(
            request.user.object_id,
            "order_confirmed",
            f"Order {order_number} placed",
            f"Thank you! Your FreshVeg order {order_number} (₹{float(total_amount):.2f}) is received.",
            link="/orders",
            related_id=str(order_doc["_id"]),
            db=db,
        )
        if is_simulated_online:
            create_customer_notification(
                request.user.object_id,
                "payment_confirmed",
                f"Payment confirmed for {order_number}",
                f"Payment of ₹{float(total_amount):.2f} is confirmed for your order.",
                link="/orders",
                related_id=str(order_doc["_id"]),
                db=db,
            )

        # Save customer's latest delivery address
        db.customers.update_one(
            {"user_id": request.user.object_id},
            {
                "$set": {
                    "address": address,
                    "city": city,
                    "state": state,
                    "pincode": pincode,
                },
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )

        return Response(
            {
                "message": "Order placed successfully!",
                "order": _enrich_orders(db, [order_doc])[0],
            },
            status=status.HTTP_201_CREATED,
        )


class OrderDetailView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request, order_id):
        order_oid = to_object_id(order_id)
        if not order_oid:
            return Response({"error": "Invalid order ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        order = db.orders.find_one({"_id": order_oid})
        if not order:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        if not request.user.is_admin and order.get("customer_id") != request.user.object_id:
            return Response(
                {"error": "You do not have permission to view this order."},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response({"order": _enrich_orders(db, [order])[0]})


class OrderStatusUpdateView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, order_id):
        order_oid = to_object_id(order_id)
        if not order_oid:
            return Response({"error": "Invalid order ID."}, status=status.HTTP_400_BAD_REQUEST)

        new_status = str(request.data.get("order_status", "")).strip()
        if new_status not in ORDER_STATUSES:
            return Response(
                {"error": f"Invalid status. Allowed: {', '.join(ORDER_STATUSES)}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        order = db.orders.find_one({"_id": order_oid})
        if not order:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        old_status = order.get("order_status")
        if old_status == "Cancelled" and new_status != "Cancelled":
            return Response(
                {"error": "Cancelled orders cannot be reopened."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        updates = {"order_status": new_status, "updated_at": utcnow()}
        actor_label = request.user.email or request.user.username or "admin"
        order_number = order.get("order_number", str(order_oid))

        if new_status in ("Shipped", "Out for Delivery", "Delivered", "Cancelled"):
            updates["delivery_status"] = new_status

        if new_status == "Cancelled" and old_status != "Cancelled":
            _restore_order_stock(db, order, reason="admin_cancelled", actor=actor_label)
            _release_coupon_usage(db, order)
            if order.get("payment_status") == "PAID":
                updates["payment_status"] = "REFUNDED"
                create_admin_notification(
                    "payment_update",
                    f"Payment refunded: {order_number}",
                    f"Payment for cancelled order {order_number} marked REFUNDED.",
                    link="/admin/orders",
                    related_id=str(order_oid),
                    db=db,
                )
            create_admin_notification(
                "order_cancelled",
                f"Order {order_number} cancelled",
                f"Order {order_number} was marked Cancelled by admin.",
                link="/admin/orders",
                related_id=str(order_oid),
                db=db,
            )
        elif new_status == "Delivered" and order.get("payment_method") == "COD":
            updates["payment_status"] = "PAID"
            create_admin_notification(
                "payment_update",
                f"COD collected: {order_number}",
                f"Cash on Delivery marked PAID upon delivery of {order_number}.",
                link="/admin/orders",
                related_id=str(order_oid),
                db=db,
            )

        db.orders.update_one({"_id": order_oid}, {"$set": updates})
        updated = db.orders.find_one({"_id": order_oid})
        create_customer_notification(
            order.get("customer_id"),
            "order_status",
            f"Order {order_number}: {new_status}",
            f"Your order {order_number} status was updated to '{new_status}'.",
            link="/orders",
            related_id=str(order_oid),
            db=db,
        )
        return Response(
            {
                "message": f"Order status updated to '{new_status}'.",
                "order": _enrich_orders(db, [updated])[0],
            }
        )


class OrderCancelView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def post(self, request, order_id):
        order_oid = to_object_id(order_id)
        if not order_oid:
            return Response({"error": "Invalid order ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        order = db.orders.find_one({"_id": order_oid})
        if not order:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        if not request.user.is_admin and order.get("customer_id") != request.user.object_id:
            return Response(
                {"error": "You do not have permission to cancel this order."},
                status=status.HTTP_403_FORBIDDEN,
            )

        current_status = order.get("order_status")
        if current_status == "Cancelled":
            return Response(
                {"error": "This order is already cancelled."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if current_status not in CANCELLABLE_STATUSES:
            return Response(
                {
                    "error": (
                        f"Orders in '{current_status}' status can no longer be cancelled."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        actor_label = request.user.email or request.user.username or "customer"
        order_number = order.get("order_number", str(order_oid))
        _restore_order_stock(db, order, reason="order_cancelled", actor=actor_label)
        _release_coupon_usage(db, order)
        updates = {
            "order_status": "Cancelled",
            "delivery_status": "Cancelled",
            "updated_at": utcnow(),
        }
        if order.get("payment_status") == "PAID":
            updates["payment_status"] = "REFUNDED"
            create_admin_notification(
                "payment_update",
                f"Refund triggered: {order_number}",
                f"Paid order {order_number} was cancelled and marked REFUNDED.",
                link="/admin/orders",
                related_id=str(order_oid),
                db=db,
            )

        create_admin_notification(
            "order_cancelled",
            f"Order cancelled: {order_number}",
            f"Order {order_number} was cancelled by {actor_label}.",
            link="/admin/orders",
            related_id=str(order_oid),
            db=db,
        )

        db.orders.update_one({"_id": order_oid}, {"$set": updates})
        updated = db.orders.find_one({"_id": order_oid})
        create_customer_notification(
            order.get("customer_id"),
            "order_status",
            f"Order {order_number} cancelled",
            f"Order {order_number} was cancelled cleanly.",
            link="/orders",
            related_id=str(order_oid),
            db=db,
        )
        return Response(
            {
                "message": "Order cancelled and stock restored.",
                "order": _enrich_orders(db, [updated])[0],
            }
        )


class AdminDashboardView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        store_cfg = get_store_settings(db)
        low_thresh = max(1, int(store_cfg.get("low_stock_threshold", 10)))
        total_products = db.products.count_documents({})
        total_categories = db.categories.count_documents({})
        total_customers = db.users.count_documents({"role": "CUSTOMER"})
        total_orders = db.orders.count_documents({})
        pending_orders = db.orders.count_documents({"order_status": "Pending"})
        confirmed_orders = db.orders.count_documents({"order_status": "Confirmed"})
        processing_orders = db.orders.count_documents(
            {"order_status": {"$in": ["Processing", "Packed"]}}
        )
        shipped_orders = db.orders.count_documents(
            {"order_status": {"$in": ["Shipped", "Out for Delivery"]}}
        )
        delivered_orders = db.orders.count_documents({"order_status": "Delivered"})
        cancelled_orders = db.orders.count_documents({"order_status": "Cancelled"})
        completed_orders = delivered_orders
        out_of_stock_products = db.products.count_documents(
            {"$or": [{"stock_quantity": {"$lte": 0}}, {"is_available": False}]}
        )
        low_stock_products = db.products.count_documents(
            {"stock_quantity": {"$gt": 0, "$lte": low_thresh}, "is_available": True}
        )

        # Total revenue from non-cancelled orders
        all_orders = list(db.orders.find({}).sort("created_at", -1))
        total_revenue = Decimal("0.00")
        status_counts = {s: 0 for s in ORDER_STATUSES}
        monthly_map = {}
        daily_map = {}
        product_sales = {}

        # Pre-seed last 6 months buckets
        now = utcnow()
        for i in range(5, -1, -1):
            dt = (now.replace(day=1) - timedelta(days=i * 28)).replace(day=1)
            key = dt.strftime("%Y-%m")
            monthly_map[key] = {
                "month": dt.strftime("%b %Y"),
                "key": key,
                "revenue": Decimal("0.00"),
                "orders": 0,
            }

        # Pre-seed last 14 days buckets
        for i in range(13, -1, -1):
            dt = now - timedelta(days=i)
            d_key = dt.strftime("%Y-%m-%d")
            daily_map[d_key] = {
                "date": d_key,
                "label": dt.strftime("%d %b"),
                "revenue": Decimal("0.00"),
                "orders": 0,
            }

        for o in all_orders:
            st = o.get("order_status", "Pending")
            status_counts[st] = status_counts.get(st, 0) + 1
            amt = to_decimal(o.get("total_amount", 0))
            created = o.get("created_at") or now
            m_key = created.strftime("%Y-%m")
            d_key = created.strftime("%Y-%m-%d")

            if st != "Cancelled":
                total_revenue += amt
                if m_key in monthly_map:
                    monthly_map[m_key]["revenue"] += amt
                if d_key in daily_map:
                    daily_map[d_key]["revenue"] += amt
                for item in o.get("items", []):
                    pid = str(item.get("product_id", item.get("name")))
                    if pid not in product_sales:
                        product_sales[pid] = {
                            "product_id": pid,
                            "name": item.get("name", "Vegetable"),
                            "units_sold": 0,
                            "revenue": Decimal("0.00"),
                        }
                    product_sales[pid]["units_sold"] += int(item.get("quantity", 0))
                    product_sales[pid]["revenue"] += to_decimal(item.get("line_total", 0))

            if m_key in monthly_map:
                monthly_map[m_key]["orders"] += 1
            if d_key in daily_map:
                daily_map[d_key]["orders"] += 1

        monthly_sales = [
            {
                "month": v["month"],
                "revenue": float(v["revenue"]),
                "orders": v["orders"],
            }
            for v in sorted(monthly_map.values(), key=lambda x: x["key"])
        ]

        daily_sales = [
            {
                "date": v["date"],
                "label": v["label"],
                "revenue": float(v["revenue"]),
                "orders": v["orders"],
            }
            for v in sorted(daily_map.values(), key=lambda x: x["date"])
        ]

        best_selling = sorted(
            product_sales.values(),
            key=lambda x: x["units_sold"],
            reverse=True,
        )[:6]
        best_selling_serialized = [
            {
                "product_id": b["product_id"],
                "name": b["name"],
                "units_sold": b["units_sold"],
                "revenue": float(b["revenue"]),
            }
            for b in best_selling
        ]

        recent_orders = _enrich_orders(db, all_orders[:6])

        recent_customer_docs = list(
            db.users.find({"role": "CUSTOMER"}, {"password_hash": 0})
            .sort("created_at", -1)
            .limit(6)
        )
        recent_customers = [serialize_doc(u) for u in recent_customer_docs]

        categories_map = {str(c["_id"]): c["name"] for c in db.categories.find({}, {"name": 1})}
        low_stock_docs = list(
            db.products.find(
                {"$or": [{"stock_quantity": {"$lte": low_thresh}}, {"is_available": False}]}
            )
            .sort("stock_quantity", 1)
            .limit(6)
        )
        low_stock_items = []
        for p in low_stock_docs:
            item = serialize_doc(p)
            item["category_name"] = categories_map.get(item.get("category_id", ""), "Uncategorized")
            low_stock_items.append(item)

        return Response(
            {
                "metrics": {
                    "total_products": total_products,
                    "total_categories": total_categories,
                    "total_customers": total_customers,
                    "total_orders": total_orders,
                    "total_revenue": float(total_revenue),
                    "pending_orders": pending_orders,
                    "confirmed_orders": confirmed_orders,
                    "processing_orders": processing_orders,
                    "shipped_orders": shipped_orders,
                    "delivered_orders": delivered_orders,
                    "completed_orders": completed_orders,
                    "cancelled_orders": cancelled_orders,
                    "low_stock_products": low_stock_products,
                    "out_of_stock_products": out_of_stock_products,
                },
                "daily_sales": daily_sales,
                "monthly_sales": monthly_sales,
                "order_status_breakdown": [
                    {"status": k, "count": v} for k, v in status_counts.items()
                ],
                "best_selling_vegetables": best_selling_serialized,
                "recent_orders": recent_orders,
                "recent_customers": recent_customers,
                "low_stock_items": low_stock_items,
            }
        )


class AdminReportsView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        start_str = str(request.query_params.get("start_date", "")).strip()
        end_str = str(request.query_params.get("end_date", "")).strip()

        date_query = {}
        try:
            if start_str:
                start_dt = datetime.strptime(start_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
                date_query["$gte"] = start_dt
            if end_str:
                end_dt = datetime.strptime(end_str, "%Y-%m-%d").replace(
                    hour=23, minute=59, second=59, microsecond=999999, tzinfo=timezone.utc
                )
                date_query["$lte"] = end_dt
        except ValueError:
            return Response(
                {"error": "Invalid date format. Use YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        base_query = {"created_at": date_query} if date_query else {}
        all_orders = list(db.orders.find(base_query).sort("created_at", 1))
        orders = [o for o in all_orders if o.get("order_status") != "Cancelled"]

        products = {str(p["_id"]): p for p in db.products.find({})}
        categories = {str(c["_id"]): c["name"] for c in db.categories.find({})}

        category_revenue = {}
        payment_breakdown = {
            "COD": {"count": 0, "revenue": 0.0},
            "ONLINE_SIMULATED": {"count": 0, "revenue": 0.0},
        }
        status_counts = {s: 0 for s in ORDER_STATUSES}
        daily_map = {}
        weekly_map = {}
        monthly_map = {}
        yearly_map = {}
        product_perf = {}

        for o in all_orders:
            st = o.get("order_status", "Pending")
            status_counts[st] = status_counts.get(st, 0) + 1

        total_orders = len(orders)
        total_revenue = Decimal("0.00")
        now = utcnow()

        for o in orders:
            amt = to_decimal(o.get("total_amount", 0))
            total_revenue += amt
            created = o.get("created_at") or now

            d_key = created.strftime("%Y-%m-%d")
            if d_key not in daily_map:
                daily_map[d_key] = {
                    "date": d_key,
                    "label": created.strftime("%d %b"),
                    "orders": 0,
                    "revenue": 0.0,
                }
            daily_map[d_key]["orders"] += 1
            daily_map[d_key]["revenue"] = round(daily_map[d_key]["revenue"] + float(amt), 2)

            iso_year, iso_week, _ = created.isocalendar()
            w_key = f"{iso_year}-W{iso_week:02d}"
            if w_key not in weekly_map:
                weekly_map[w_key] = {
                    "week": w_key,
                    "label": f"Wk {iso_week}, {iso_year}",
                    "orders": 0,
                    "revenue": 0.0,
                }
            weekly_map[w_key]["orders"] += 1
            weekly_map[w_key]["revenue"] = round(weekly_map[w_key]["revenue"] + float(amt), 2)

            m_key = created.strftime("%Y-%m")
            if m_key not in monthly_map:
                monthly_map[m_key] = {
                    "key": m_key,
                    "month": created.strftime("%b %Y"),
                    "orders": 0,
                    "revenue": 0.0,
                }
            monthly_map[m_key]["orders"] += 1
            monthly_map[m_key]["revenue"] = round(monthly_map[m_key]["revenue"] + float(amt), 2)

            y_key = created.strftime("%Y")
            if y_key not in yearly_map:
                yearly_map[y_key] = {
                    "year": y_key,
                    "label": y_key,
                    "orders": 0,
                    "revenue": 0.0,
                }
            yearly_map[y_key]["orders"] += 1
            yearly_map[y_key]["revenue"] = round(yearly_map[y_key]["revenue"] + float(amt), 2)

            pm = o.get("payment_method", "COD")
            if pm not in payment_breakdown:
                payment_breakdown[pm] = {"count": 0, "revenue": 0.0}
            payment_breakdown[pm]["count"] += 1
            payment_breakdown[pm]["revenue"] = round(payment_breakdown[pm]["revenue"] + float(amt), 2)

            for item in o.get("items", []):
                pid = str(item.get("product_id", ""))
                prod = products.get(pid, {})
                cat_name = categories.get(str(prod.get("category_id", "")), "Other")
                qty = int(item.get("quantity", 0))
                line_rev = decimal_to_float(item.get("line_total", 0))

                if cat_name not in category_revenue:
                    category_revenue[cat_name] = {"category": cat_name, "units": 0, "revenue": 0.0}
                category_revenue[cat_name]["units"] += qty
                category_revenue[cat_name]["revenue"] = round(
                    category_revenue[cat_name]["revenue"] + line_rev, 2
                )

                pkey = pid or item.get("name", "item")
                if pkey not in product_perf:
                    product_perf[pkey] = {
                        "product_id": pkey,
                        "name": prod.get("name") or item.get("name", "Vegetable"),
                        "category": cat_name,
                        "units_sold": 0,
                        "revenue": 0.0,
                        "current_stock": prod.get("stock_quantity", 0),
                    }
                product_perf[pkey]["units_sold"] += qty
                product_perf[pkey]["revenue"] = round(product_perf[pkey]["revenue"] + line_rev, 2)

        avg_order_value = (
            float((total_revenue / total_orders).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
            if total_orders > 0
            else 0.0
        )

        return Response(
            {
                "summary": {
                    "total_orders": len(all_orders),
                    "completed_or_active_orders": total_orders,
                    "completed_orders": status_counts.get("Delivered", 0),
                    "cancelled_orders": status_counts.get("Cancelled", 0),
                    "total_revenue": float(total_revenue),
                    "average_order_value": avg_order_value,
                    "newsletter_subscribers": db.newsletter_subscribers.count_documents({}),
                    "contact_messages": db.contact_messages.count_documents({}),
                },
                "daily_sales": sorted(daily_map.values(), key=lambda x: x["date"])[-14:],
                "weekly_sales": sorted(weekly_map.values(), key=lambda x: x["week"])[-10:],
                "monthly_sales": sorted(monthly_map.values(), key=lambda x: x["key"])[-12:],
                "yearly_sales": sorted(yearly_map.values(), key=lambda x: x["year"])[-5:],
                "order_statistics": [
                    {"status": k, "count": v} for k, v in status_counts.items()
                ],
                "product_performance": sorted(
                    product_perf.values(), key=lambda x: x["revenue"], reverse=True
                ),
                "category_sales": sorted(
                    category_revenue.values(), key=lambda x: x["revenue"], reverse=True
                ),
                "payment_breakdown": [
                    {"method": k, "count": v["count"], "revenue": v["revenue"]}
                    for k, v in payment_breakdown.items()
                ],
            }
        )


class AdminInventoryView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        store_cfg = get_store_settings(db)
        low_thresh = max(1, int(store_cfg.get("low_stock_threshold", 10)))
        docs = list(db.products.find({}).sort("stock_quantity", 1))
        categories = {str(c["_id"]): c["name"] for c in db.categories.find({})}
        items = []
        low_stock_count = 0
        out_of_stock_count = 0
        total_stock_units = 0
        inventory_value = Decimal("0.00")

        for d in docs:
            item = serialize_doc(d)
            item["category_name"] = categories.get(item.get("category_id", ""), "Uncategorized")
            qty = int(item.get("stock_quantity", 0))
            price_dec = to_decimal(d.get("price", 0))
            total_stock_units += max(0, qty)
            inventory_value += price_dec * max(0, qty)
            if qty == 0 or not item.get("is_available", True):
                out_of_stock_count += 1
            elif qty <= low_thresh:
                low_stock_count += 1
            items.append(item)

        log_docs = list(db.inventory_logs.find({}).sort("created_at", -1).limit(50))
        logs = [serialize_doc(l) for l in log_docs]

        return Response(
            {
                "inventory": items,
                "logs": logs,
                "summary": {
                    "total_skus": len(items),
                    "total_stock_units": total_stock_units,
                    "inventory_value": float(inventory_value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                    "low_stock_count": low_stock_count,
                    "out_of_stock_count": out_of_stock_count,
                },
            }
        )
