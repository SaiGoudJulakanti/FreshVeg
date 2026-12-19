"""Coupon management, Delivery administration, and Admin Notification Center API views."""

from datetime import datetime, timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from accounts.validators import normalize_phone, validate_phone
from database.activity import create_admin_notification, create_customer_notification
from database.mongo import (
    assert_no_mongo_operators,
    get_db,
    serialize_doc,
    to_decimal,
    to_decimal128,
    to_object_id,
    utcnow,
)
from orders.coupons_utils import evaluate_coupon

DELIVERY_STATUSES = [
    "Awaiting Dispatch",
    "Assigned",
    "Dispatched",
    "Out for Delivery",
    "Delivered",
]


def _parse_bool(val, default=True):
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        return val.strip().lower() in ("true", "1", "yes", "on")
    return default


def _parse_expiry(raw):
    if raw in (None, "", "null"):
        return None
    s = str(raw).strip()
    if len(s) == 10:
        return datetime.strptime(s, "%Y-%m-%d").replace(
            hour=23, minute=59, second=59, tzinfo=timezone.utc
        )
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


class CouponListCreateView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        docs = list(db.coupons.find({}).sort("created_at", -1))
        return Response({"coupons": [serialize_doc(c) for c in docs]})

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        code = str(request.data.get("code", "")).strip().upper()
        description = str(request.data.get("description", "")).strip()
        discount_type = str(request.data.get("discount_type", "percentage")).strip().lower()

        if len(code) < 3 or not code.isalnum():
            return Response(
                {"error": "Coupon code must be at least 3 alphanumeric characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if discount_type not in ("percentage", "fixed"):
            return Response(
                {"error": "Discount type must be 'percentage' or 'fixed'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            discount_value = to_decimal(request.data.get("discount_value"))
            if discount_value <= 0:
                raise ValueError("Discount value must be greater than zero.")
            if discount_type == "percentage" and discount_value > 100:
                raise ValueError("Percentage discount cannot exceed 100%.")
            min_order = to_decimal(request.data.get("min_order_amount") or 0)
            if min_order < 0:
                raise ValueError("Minimum order amount cannot be negative.")
            max_disc_raw = request.data.get("max_discount")
            max_discount = (
                to_decimal128(to_decimal(max_disc_raw))
                if max_disc_raw not in (None, "", "null")
                else None
            )
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        usage_raw = request.data.get("usage_limit")
        usage_limit = None
        if usage_raw not in (None, "", "null"):
            try:
                usage_limit = int(usage_raw)
                if usage_limit <= 0:
                    raise ValueError()
            except (ValueError, TypeError):
                return Response(
                    {"error": "Usage limit must be a positive integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        try:
            expires_at = _parse_expiry(request.data.get("expires_at"))
        except ValueError:
            return Response(
                {"error": "Invalid expiry date format."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        if db.coupons.find_one({"code": code}):
            return Response(
                {"error": f"Coupon code '{code}' already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cat_raw = request.data.get("category_id")
        category_oid = None
        if cat_raw not in (None, "", "null"):
            category_oid = to_object_id(str(cat_raw))
            if not category_oid or not db.categories.find_one({"_id": category_oid}):
                return Response(
                    {"error": "Selected category_id does not exist."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        now = utcnow()
        doc = {
            "code": code,
            "description": description,
            "discount_type": discount_type,
            "discount_value": to_decimal128(discount_value),
            "max_discount": max_discount,
            "min_order_amount": to_decimal128(min_order),
            "usage_limit": usage_limit,
            "used_count": 0,
            "expires_at": expires_at,
            "first_order_only": _parse_bool(request.data.get("first_order_only", False), False),
            "category_id": category_oid,
            "is_active": _parse_bool(request.data.get("is_active", True), True),
            "created_at": now,
            "updated_at": now,
        }
        res = db.coupons.insert_one(doc)
        doc["_id"] = res.inserted_id
        return Response(
            {"message": f"Coupon '{code}' created successfully.", "coupon": serialize_doc(doc)},
            status=status.HTTP_201_CREATED,
        )


class CouponDetailView(APIView):
    permission_classes = [IsAdminRole]

    def put(self, request, coupon_id):
        c_oid = to_object_id(coupon_id)
        if not c_oid:
            return Response({"error": "Invalid coupon ID."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.coupons.find_one({"_id": c_oid})
        if not existing:
            return Response({"error": "Coupon not found."}, status=status.HTTP_404_NOT_FOUND)

        code = str(request.data.get("code", existing["code"])).strip().upper()
        if len(code) < 3 or not code.isalnum():
            return Response(
                {"error": "Coupon code must be at least 3 alphanumeric characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if db.coupons.find_one({"_id": {"$ne": c_oid}, "code": code}):
            return Response(
                {"error": f"Coupon code '{code}' already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        discount_type = str(
            request.data.get("discount_type", existing.get("discount_type", "percentage"))
        ).strip().lower()
        if discount_type not in ("percentage", "fixed"):
            return Response(
                {"error": "Discount type must be 'percentage' or 'fixed'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            discount_value = (
                to_decimal(request.data.get("discount_value"))
                if "discount_value" in request.data
                else to_decimal(existing["discount_value"])
            )
            if discount_value <= 0:
                raise ValueError("Discount value must be greater than zero.")
            if discount_type == "percentage" and discount_value > 100:
                raise ValueError("Percentage discount cannot exceed 100%.")
            min_order = (
                to_decimal(request.data.get("min_order_amount") or 0)
                if "min_order_amount" in request.data
                else to_decimal(existing.get("min_order_amount", 0))
            )
            if "max_discount" in request.data:
                raw_max = request.data.get("max_discount")
                max_discount = (
                    to_decimal128(to_decimal(raw_max))
                    if raw_max not in (None, "", "null")
                    else None
                )
            else:
                max_discount = existing.get("max_discount")
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        usage_limit = existing.get("usage_limit")
        if "usage_limit" in request.data:
            raw_usage = request.data.get("usage_limit")
            if raw_usage in (None, "", "null"):
                usage_limit = None
            else:
                try:
                    usage_limit = int(raw_usage)
                    if usage_limit <= 0:
                        raise ValueError()
                except (ValueError, TypeError):
                    return Response(
                        {"error": "Usage limit must be a positive integer."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

        expires_at = existing.get("expires_at")
        if "expires_at" in request.data:
            try:
                expires_at = _parse_expiry(request.data.get("expires_at"))
            except ValueError:
                return Response(
                    {"error": "Invalid expiry date format."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        category_oid = existing.get("category_id")
        if "category_id" in request.data:
            cat_raw = request.data.get("category_id")
            if cat_raw in (None, "", "null"):
                category_oid = None
            else:
                category_oid = to_object_id(str(cat_raw))
                if not category_oid or not db.categories.find_one({"_id": category_oid}):
                    return Response(
                        {"error": "Selected category_id does not exist."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

        db.coupons.update_one(
            {"_id": c_oid},
            {
                "$set": {
                    "code": code,
                    "description": str(
                        request.data.get("description", existing.get("description", ""))
                    ).strip(),
                    "discount_type": discount_type,
                    "discount_value": to_decimal128(discount_value),
                    "max_discount": max_discount,
                    "min_order_amount": to_decimal128(min_order),
                    "usage_limit": usage_limit,
                    "expires_at": expires_at,
                    "first_order_only": (
                        _parse_bool(request.data.get("first_order_only"))
                        if "first_order_only" in request.data
                        else bool(existing.get("first_order_only", False))
                    ),
                    "category_id": category_oid,
                    "is_active": (
                        _parse_bool(request.data.get("is_active"))
                        if "is_active" in request.data
                        else existing.get("is_active", True)
                    ),
                    "updated_at": utcnow(),
                }
            },
        )
        updated = db.coupons.find_one({"_id": c_oid})
        return Response({"message": "Coupon updated successfully.", "coupon": serialize_doc(updated)})

    def delete(self, request, coupon_id):
        c_oid = to_object_id(coupon_id)
        if not c_oid:
            return Response({"error": "Invalid coupon ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.coupons.find_one({"_id": c_oid})
        if not existing:
            return Response({"error": "Coupon not found."}, status=status.HTTP_404_NOT_FOUND)

        db.coupons.delete_one({"_id": c_oid})
        return Response({"message": f"Coupon '{existing['code']}' deleted successfully."})


class CouponValidateView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        code = str(request.data.get("code", "")).strip().upper()
        try:
            subtotal = to_decimal(request.data.get("subtotal", 0))
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        if not code:
            return Response({"error": "Enter a coupon code."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        customer_id = getattr(request.user, "object_id", None) if getattr(request.user, "is_authenticated", False) else None
        raw_items = request.data.get("items")
        resolved_items = None
        if isinstance(raw_items, list) and raw_items:
            resolved_items = []
            computed_subtotal = to_decimal("0")
            for entry in raw_items:
                if not isinstance(entry, dict):
                    continue
                p_oid = to_object_id(str(entry.get("product_id", "")))
                if not p_oid:
                    continue
                try:
                    qty = int(entry.get("quantity", 0))
                except (ValueError, TypeError):
                    qty = 0
                if qty <= 0:
                    continue
                p_doc = db.products.find_one({"_id": p_oid})
                if p_doc:
                    line_tot = to_decimal(p_doc["price"]) * qty
                    computed_subtotal += line_tot
                    resolved_items.append(
                        {"category_id": p_doc.get("category_id"), "line_total": line_tot}
                    )
            if resolved_items:
                subtotal = computed_subtotal

        try:
            discount, coupon_doc = evaluate_coupon(
                db, code, subtotal, customer_id=customer_id, items=resolved_items
            )
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        payload = {
            "valid": True,
            "code": code,
            "discount": float(discount),
            "description": coupon_doc.get("description", "") if coupon_doc else "",
            "discount_type": coupon_doc.get("discount_type", "percentage") if coupon_doc else "percentage",
            "discount_value": float(to_decimal(coupon_doc["discount_value"])) if coupon_doc else 10.0,
            "max_discount": (
                float(to_decimal(coupon_doc["max_discount"]))
                if coupon_doc and coupon_doc.get("max_discount") is not None
                else (100.0 if not coupon_doc else None)
            ),
            "min_order_amount": float(to_decimal(coupon_doc.get("min_order_amount", 0))) if coupon_doc else 0.0,
            "first_order_only": bool(coupon_doc.get("first_order_only", False)) if coupon_doc else False,
            "category_id": str(coupon_doc["category_id"]) if coupon_doc and coupon_doc.get("category_id") else None,
        }
        return Response(payload)


class AdminDeliveryListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        filter_mode = str(request.query_params.get("filter", "all")).strip()
        orders = list(
            db.orders.find({"order_status": {"$ne": "Cancelled"}}).sort("created_at", -1)
        )

        cust_ids = list({o.get("customer_id") for o in orders if o.get("customer_id")})
        users = {
            str(u["_id"]): u
            for u in db.users.find({"_id": {"$in": cust_ids}}, {"full_name": 1, "email": 1})
        }

        awaiting_count = 0
        in_transit_count = 0
        delivered_count = 0
        deliveries = []

        for o in orders:
            ost = o.get("order_status", "Pending")
            dst = o.get("delivery_status")
            if not dst:
                if ost == "Delivered":
                    dst = "Delivered"
                elif ost in ("Shipped", "Out for Delivery"):
                    dst = "Out for Delivery" if ost == "Out for Delivery" else "Dispatched"
                else:
                    dst = "Awaiting Dispatch"

            if dst == "Delivered":
                delivered_count += 1
            elif dst in ("Assigned", "Dispatched", "Out for Delivery"):
                in_transit_count += 1
            else:
                awaiting_count += 1

            if filter_mode == "awaiting" and dst != "Awaiting Dispatch":
                continue
            if filter_mode == "pending" and dst == "Delivered":
                continue
            if filter_mode == "delivered" and dst != "Delivered":
                continue

            item = serialize_doc(o)
            u = users.get(item.get("customer_id", ""), {})
            item["customer_name"] = u.get("full_name") or item.get("delivery_address", {}).get("full_name", "Customer")
            item["delivery_status"] = dst
            item["delivery_staff_name"] = o.get("delivery_staff_name", "")
            item["delivery_staff_phone"] = o.get("delivery_staff_phone", "")
            deliveries.append(item)

        return Response(
            {
                "deliveries": deliveries,
                "summary": {
                    "total_active": len(orders),
                    "awaiting_dispatch": awaiting_count,
                    "in_transit": in_transit_count,
                    "delivered": delivered_count,
                },
            }
        )


class OrderDeliveryUpdateView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, order_id):
        order_oid = to_object_id(order_id)
        if not order_oid:
            return Response({"error": "Invalid order ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        order = db.orders.find_one({"_id": order_oid})
        if not order:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        if order.get("order_status") == "Cancelled":
            return Response(
                {"error": "Cannot update delivery for a cancelled order."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        staff_name = str(
            request.data.get("delivery_staff_name", order.get("delivery_staff_name", ""))
        ).strip()
        staff_phone_raw = str(
            request.data.get("delivery_staff_phone", order.get("delivery_staff_phone", ""))
        ).strip()
        if staff_phone_raw and not validate_phone(staff_phone_raw):
            return Response(
                {"error": "Enter a valid 10-digit delivery partner phone number."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        delivery_status = str(
            request.data.get("delivery_status", order.get("delivery_status", "Awaiting Dispatch"))
        ).strip()
        if delivery_status not in DELIVERY_STATUSES:
            return Response(
                {"error": f"Invalid delivery status. Allowed: {', '.join(DELIVERY_STATUSES)}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = utcnow()
        updates = {
            "delivery_staff_name": staff_name,
            "delivery_staff_phone": normalize_phone(staff_phone_raw) if staff_phone_raw else "",
            "delivery_status": delivery_status,
            "updated_at": now,
        }

        if delivery_status == "Dispatched":
            updates["dispatched_at"] = order.get("dispatched_at") or now
            if order.get("order_status") in ("Pending", "Confirmed", "Processing", "Packed"):
                updates["order_status"] = "Shipped"
        elif delivery_status == "Out for Delivery":
            updates["dispatched_at"] = order.get("dispatched_at") or now
            updates["order_status"] = "Out for Delivery"
        elif delivery_status == "Delivered":
            updates["delivered_at"] = now
            updates["order_status"] = "Delivered"
            if order.get("payment_method") == "COD":
                updates["payment_status"] = "PAID"
                create_admin_notification(
                    "payment_update",
                    f"COD Payment Collected: {order.get('order_number')}",
                    f"Payment marked PAID upon delivery of order {order.get('order_number')}.",
                    link="/admin/orders",
                    related_id=str(order_oid),
                    db=db,
                )

        db.orders.update_one({"_id": order_oid}, {"$set": updates})
        updated = db.orders.find_one({"_id": order_oid})
        create_customer_notification(
            order.get("customer_id"),
            "delivery_update",
            f"Delivery update for {order.get('order_number', 'your order')}",
            f"Your delivery status is now '{delivery_status}'."
            + (f" Assigned to {staff_name}." if staff_name else ""),
            link="/orders",
            related_id=str(order_oid),
            db=db,
        )
        return Response(
            {
                "message": "Delivery details updated successfully.",
                "order": serialize_doc(updated),
            }
        )


class AdminNotificationListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        unread_only = request.query_params.get("unread_only") == "true"
        query = {"is_read": False} if unread_only else {}
        docs = list(db.admin_notifications.find(query).sort("created_at", -1).limit(60))
        unread_count = db.admin_notifications.count_documents({"is_read": False})
        return Response(
            {
                "notifications": [serialize_doc(n) for n in docs],
                "unread_count": unread_count,
            }
        )


class AdminNotificationReadView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, notification_id):
        n_oid = to_object_id(notification_id)
        if not n_oid:
            return Response({"error": "Invalid notification ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        res = db.admin_notifications.update_one(
            {"_id": n_oid},
            {"$set": {"is_read": True, "read_at": utcnow()}},
        )
        if res.matched_count == 0:
            return Response({"error": "Notification not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"message": "Notification marked as read."})


class AdminNotificationReadAllView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request):
        db = get_db()
        db.admin_notifications.update_many(
            {"is_read": False},
            {"$set": {"is_read": True, "read_at": utcnow()}},
        )
        return Response({"message": "All notifications marked as read."})
