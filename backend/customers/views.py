"""Customer management API views (Admin only)."""

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from accounts.validators import normalize_phone, validate_phone, validate_pincode
from database.mongo import (
    assert_no_mongo_operators,
    escape_regex,
    get_db,
    serialize_doc,
    to_decimal,
    to_object_id,
    utcnow,
)


class CustomerListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        db = get_db()
        search = str(request.query_params.get("search", "")).strip()
        query = {"role": "CUSTOMER"}
        if search:
            safe_q = escape_regex(search)
            query["$or"] = [
                {"full_name": {"$regex": safe_q, "$options": "i"}},
                {"username": {"$regex": safe_q, "$options": "i"}},
                {"email": {"$regex": safe_q, "$options": "i"}},
                {"phone": {"$regex": safe_q, "$options": "i"}},
            ]

        users = list(db.users.find(query).sort("created_at", -1))
        user_ids = [u["_id"] for u in users]

        profiles = {
            str(c["user_id"]): c
            for c in db.customers.find({"user_id": {"$in": user_ids}})
        }

        orders = list(db.orders.find({"customer_id": {"$in": user_ids}}))
        order_stats = {}
        for o in orders:
            cid = str(o["customer_id"])
            if cid not in order_stats:
                order_stats[cid] = {"count": 0, "total_spent": 0.0}
            order_stats[cid]["count"] += 1
            if o.get("order_status") != "Cancelled":
                order_stats[cid]["total_spent"] = round(
                    order_stats[cid]["total_spent"] + float(to_decimal(o.get("total_amount", 0))),
                    2,
                )

        customers = []
        for u in users:
            uid = str(u["_id"])
            prof = profiles.get(uid, {})
            stats = order_stats.get(uid, {"count": 0, "total_spent": 0.0})
            customers.append(
                {
                    "id": uid,
                    "full_name": u.get("full_name", ""),
                    "username": u.get("username", ""),
                    "email": u.get("email", ""),
                    "phone": u.get("phone", ""),
                    "is_active": bool(u.get("is_active", True)),
                    "address": prof.get("address", ""),
                    "city": prof.get("city", ""),
                    "state": prof.get("state", ""),
                    "pincode": prof.get("pincode", ""),
                    "order_count": stats["count"],
                    "total_spent": stats["total_spent"],
                    "created_at": serialize_doc(u).get("created_at"),
                }
            )

        return Response({"customers": customers, "total": len(customers)})


class CustomerDetailView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, customer_id):
        user_oid = to_object_id(customer_id)
        if not user_oid:
            return Response({"error": "Invalid customer ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        u = db.users.find_one({"_id": user_oid, "role": "CUSTOMER"})
        if not u:
            return Response({"error": "Customer not found."}, status=status.HTTP_404_NOT_FOUND)

        prof = db.customers.find_one({"user_id": user_oid}) or {}
        orders = [
            serialize_doc(o)
            for o in db.orders.find({"customer_id": user_oid}).sort("created_at", -1)
        ]

        customer = {
            "id": str(u["_id"]),
            "full_name": u.get("full_name", ""),
            "username": u.get("username", ""),
            "email": u.get("email", ""),
            "phone": u.get("phone", ""),
            "is_active": bool(u.get("is_active", True)),
            "address": prof.get("address", ""),
            "city": prof.get("city", ""),
            "state": prof.get("state", ""),
            "pincode": prof.get("pincode", ""),
            "created_at": serialize_doc(u).get("created_at"),
        }
        return Response({"customer": customer, "orders": orders})

    def put(self, request, customer_id):
        """Allow admin to update permitted non-credential customer details."""
        user_oid = to_object_id(customer_id)
        if not user_oid:
            return Response({"error": "Invalid customer ID."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        u = db.users.find_one({"_id": user_oid, "role": "CUSTOMER"})
        if not u:
            return Response({"error": "Customer not found."}, status=status.HTTP_404_NOT_FOUND)

        full_name = str(request.data.get("full_name", u.get("full_name", ""))).strip()
        phone_raw = str(request.data.get("phone", u.get("phone", ""))).strip()
        address = str(request.data.get("address", "")).strip()
        city = str(request.data.get("city", "")).strip()
        state = str(request.data.get("state", "")).strip()
        pincode = str(request.data.get("pincode", "")).strip()

        if len(full_name) < 2:
            return Response(
                {"error": "Customer full name must be at least 2 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not validate_phone(phone_raw):
            return Response(
                {"error": "Enter a valid 10-digit mobile number."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if pincode and not validate_pincode(pincode):
            return Response(
                {"error": "PIN code must be 6 digits."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db.users.update_one(
            {"_id": user_oid, "role": "CUSTOMER"},
            {
                "$set": {
                    "full_name": full_name,
                    "phone": normalize_phone(phone_raw),
                    "updated_at": utcnow(),
                }
            },
        )

        db.customers.update_one(
            {"user_id": user_oid},
            {
                "$set": {
                    "address": address,
                    "city": city,
                    "state": state,
                    "pincode": pincode,
                },
                "$setOnInsert": {"created_at": utcnow()},
            },
            upsert=True,
        )

        updated_u = db.users.find_one({"_id": user_oid})
        updated_prof = db.customers.find_one({"user_id": user_oid}) or {}
        return Response(
            {
                "message": "Customer profile updated successfully.",
                "customer": {
                    "id": str(updated_u["_id"]),
                    "full_name": updated_u.get("full_name", ""),
                    "username": updated_u.get("username", ""),
                    "email": updated_u.get("email", ""),
                    "phone": updated_u.get("phone", ""),
                    "is_active": bool(updated_u.get("is_active", True)),
                    "address": updated_prof.get("address", ""),
                    "city": updated_prof.get("city", ""),
                    "state": updated_prof.get("state", ""),
                    "pincode": updated_prof.get("pincode", ""),
                    "created_at": serialize_doc(updated_u).get("created_at"),
                },
            }
        )


class CustomerStatusToggleView(APIView):
    permission_classes = [IsAdminRole]

    def patch(self, request, customer_id):
        user_oid = to_object_id(customer_id)
        if not user_oid:
            return Response({"error": "Invalid customer ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        u = db.users.find_one({"_id": user_oid, "role": "CUSTOMER"})
        if not u:
            return Response({"error": "Customer not found."}, status=status.HTTP_404_NOT_FOUND)

        if "is_active" in request.data:
            new_active = bool(request.data.get("is_active"))
        else:
            new_active = not bool(u.get("is_active", True))

        db.users.update_one(
            {"_id": user_oid},
            {"$set": {"is_active": new_active, "updated_at": utcnow()}},
        )
        action = "activated" if new_active else "deactivated"
        return Response(
            {
                "message": f"Customer account {action} successfully.",
                "is_active": new_active,
            }
        )
