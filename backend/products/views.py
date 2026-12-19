"""Product catalog, search, filtering, pagination, and admin CRUD API views."""

import math
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from database.activity import record_stock_change
from database.media_utils import save_uploaded_image
from database.mongo import (
    assert_no_mongo_operators,
    escape_regex,
    get_db,
    serialize_doc,
    to_decimal,
    to_decimal128,
    to_object_id,
    utcnow,
)

ALLOWED_UNITS = {"kg", "500g", "250g", "bunch", "piece"}


def _parse_bool(val, default=True):
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        return val.strip().lower() in ("true", "1", "yes", "on")
    return default


def _enrich_products(db, docs: list[dict]) -> list[dict]:
    cat_ids = list({d.get("category_id") for d in docs if d.get("category_id")})
    categories = {
        str(c["_id"]): c["name"]
        for c in db.categories.find({"_id": {"$in": cat_ids}}, {"name": 1})
    }
    prod_ids = [d["_id"] for d in docs if d.get("_id")]
    ratings_map = {}
    if prod_ids:
        agg = db.product_reviews.aggregate(
            [
                {"$match": {"product_id": {"$in": prod_ids}, "is_visible": {"$ne": False}}},
                {
                    "$group": {
                        "_id": "$product_id",
                        "avg_rating": {"$avg": "$rating"},
                        "review_count": {"$sum": 1},
                    }
                },
            ]
        )
        for row in agg:
            ratings_map[str(row["_id"])] = {
                "average_rating": round(float(row.get("avg_rating", 0)), 1),
                "review_count": int(row.get("review_count", 0)),
            }

    enriched = []
    for doc in docs:
        item = serialize_doc(doc)
        item["category_name"] = categories.get(item.get("category_id", ""), "Uncategorized")
        rating_info = ratings_map.get(item["id"], {"average_rating": 0.0, "review_count": 0})
        item["average_rating"] = rating_info["average_rating"]
        item["review_count"] = rating_info["review_count"]
        enriched.append(item)
    return enriched


class ProductListCreateView(APIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAdminRole()]
        return [AllowAny()]

    def get(self, request):
        db = get_db()
        params = request.query_params
        and_clauses = []

        is_admin = bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and getattr(request.user, "role", None) == "ADMIN"
        )
        include_unavailable = is_admin and params.get("include_unavailable") == "true"

        # Hide deactivated products & products in deactivated categories from customer storefront
        if not include_unavailable:
            and_clauses.append({"is_available": True})
            active_cat_ids = [
                c["_id"] for c in db.categories.find({"is_active": True}, {"_id": 1})
            ]
            and_clauses.append({"category_id": {"$in": active_cat_ids}})

        # Search filter (safe escaped regex)
        search = str(params.get("search", "")).strip()
        if search:
            safe_q = escape_regex(search)
            and_clauses.append(
                {
                    "$or": [
                        {"name": {"$regex": safe_q, "$options": "i"}},
                        {"description": {"$regex": safe_q, "$options": "i"}},
                    ]
                }
            )

        # Category filter by ID or category name
        category_param = str(params.get("category") or params.get("category_id") or "").strip()
        if category_param and category_param.lower() != "all":
            cat_oid = to_object_id(category_param)
            if cat_oid:
                and_clauses.append({"category_id": cat_oid})
            else:
                cat_doc = db.categories.find_one(
                    {"name": {"$regex": f"^{escape_regex(category_param)}$", "$options": "i"}}
                )
                if cat_doc:
                    and_clauses.append({"category_id": cat_doc["_id"]})
                else:
                    return Response(
                        {"products": [], "total": 0, "page": 1, "page_size": 12, "total_pages": 1}
                    )

        # Price range filtering (safe Decimal128)
        price_filter = {}
        min_price = params.get("min_price")
        max_price = params.get("max_price")
        try:
            if min_price not in (None, ""):
                price_filter["$gte"] = to_decimal128(min_price)
            if max_price not in (None, ""):
                price_filter["$lte"] = to_decimal128(max_price)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        if price_filter:
            and_clauses.append({"price": price_filter})

        # Availability filtering
        available = params.get("available")
        if available == "true":
            and_clauses.append({"is_available": True, "stock_quantity": {"$gt": 0}})
        elif available == "false":
            if include_unavailable:
                and_clauses.append(
                    {"$or": [{"is_available": False}, {"stock_quantity": {"$lte": 0}}]}
                )
            else:
                and_clauses.append({"stock_quantity": {"$lte": 0}})

        # Featured & Offers / Discounted filters
        if params.get("featured") == "true":
            and_clauses.append({"is_featured": True})
        if params.get("offers") == "true" or params.get("discounted") == "true":
            and_clauses.append(
                {
                    "$or": [
                        {"offer_badge": {"$exists": True, "$ne": ""}},
                        {"$expr": {"$gt": [{"$ifNull": ["$original_price", 0]}, "$price"]}},
                    ]
                }
            )

        query = {"$and": and_clauses} if and_clauses else {}

        # Sorting
        sort_key = params.get("sort", "popularity")
        sort_spec = {
            "price_asc": [("price", 1), ("name", 1)],
            "price_desc": [("price", -1), ("name", 1)],
            "name_asc": [("name", 1)],
            "name_desc": [("name", -1)],
            "newest": [("created_at", -1)],
            "popularity": [("popularity", -1), ("created_at", -1)],
            "best_selling": [("popularity", -1), ("created_at", -1)],
        }.get(sort_key, [("popularity", -1), ("created_at", -1)])

        # Pagination
        try:
            page = max(1, int(params.get("page", 1)))
            page_size = min(100, max(1, int(params.get("page_size", 12))))
        except ValueError:
            page, page_size = 1, 12

        total = db.products.count_documents(query)
        total_pages = max(1, math.ceil(total / page_size))
        if page > total_pages:
            page = total_pages

        skip = (page - 1) * page_size
        docs = list(db.products.find(query).sort(sort_spec).skip(skip).limit(page_size))
        products = _enrich_products(db, docs)

        return Response(
            {
                "products": products,
                "total": total,
                "page": page,
                "page_size": page_size,
                "total_pages": total_pages,
            }
        )

    def post(self, request):
        try:
            assert_no_mongo_operators(dict(request.data))
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        name = str(request.data.get("name", "")).strip()
        description = str(request.data.get("description", "")).strip()
        category_id = str(request.data.get("category_id", "")).strip()
        unit = str(request.data.get("unit", "500g")).strip()
        offer_badge = str(request.data.get("offer_badge", "")).strip()
        image_url = str(request.data.get("image", "")).strip()

        if len(name) < 2:
            return Response({"error": "Product name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if len(description) < 5:
            return Response(
                {"error": "Product description must be at least 5 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cat_oid = to_object_id(category_id)
        if not cat_oid or not db.categories.find_one({"_id": cat_oid}):
            return Response({"error": "Valid category_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        if unit not in ALLOWED_UNITS:
            return Response(
                {"error": f"Unit must be one of: {', '.join(sorted(ALLOWED_UNITS))}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            price_dec = to_decimal(request.data.get("price"))
            if price_dec <= 0:
                raise ValueError("Price must be greater than zero.")
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        orig_price_raw = request.data.get("original_price")
        orig_price_d128 = None
        if orig_price_raw not in (None, "", "null"):
            try:
                orig_dec = to_decimal(orig_price_raw)
                if orig_dec > 0:
                    orig_price_d128 = to_decimal128(orig_dec)
            except ValueError as exc:
                return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        try:
            stock_qty = int(request.data.get("stock_quantity", 0))
            if stock_qty < 0:
                raise ValueError()
        except (ValueError, TypeError):
            return Response(
                {"error": "Stock quantity must be a non-negative integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if "image_file" in request.FILES:
            try:
                image_url = save_uploaded_image(request.FILES["image_file"], subdir="products")
            except ValueError as exc:
                return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        if not image_url:
            return Response(
                {"error": "Please provide an image URL or upload an image file."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        is_available = _parse_bool(request.data.get("is_available", True), True)
        is_featured = _parse_bool(request.data.get("is_featured", False), False)

        now = utcnow()
        doc = {
            "name": name,
            "description": description,
            "category_id": cat_oid,
            "price": to_decimal128(price_dec),
            "original_price": orig_price_d128,
            "unit": unit,
            "image": image_url,
            "stock_quantity": stock_qty,
            "is_available": is_available,
            "is_featured": is_featured,
            "offer_badge": offer_badge,
            "popularity": 0,
            "created_at": now,
            "updated_at": now,
        }
        res = db.products.insert_one(doc)
        doc["_id"] = res.inserted_id

        record_stock_change(
            doc,
            previous_qty=0,
            new_qty=stock_qty,
            reason="Initial stock added",
            actor=request.user.username,
            db=db,
        )

        enriched = _enrich_products(db, [doc])[0]
        return Response(
            {"message": "Product created successfully.", "product": enriched},
            status=status.HTTP_201_CREATED,
        )


class ProductDetailView(APIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_permissions(self):
        if self.request.method == "GET":
            return [AllowAny()]
        return [IsAdminRole()]

    def get(self, request, product_id):
        prod_oid = to_object_id(product_id)
        if not prod_oid:
            return Response({"error": "Invalid product ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        doc = db.products.find_one({"_id": prod_oid})
        if not doc:
            return Response({"error": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        is_admin = bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and getattr(request.user, "role", None) == "ADMIN"
        )
        if not is_admin:
            if not doc.get("is_available", True):
                return Response({"error": "Product is currently unavailable."}, status=status.HTTP_404_NOT_FOUND)
            cat_doc = db.categories.find_one({"_id": doc.get("category_id")}, {"is_active": 1})
            if not cat_doc or not cat_doc.get("is_active", True):
                return Response({"error": "Product is currently unavailable."}, status=status.HTTP_404_NOT_FOUND)

        product = _enrich_products(db, [doc])[0]
        related_docs = list(
            db.products.find(
                {
                    "_id": {"$ne": prod_oid},
                    "category_id": doc["category_id"],
                    "is_available": True,
                }
            )
            .sort("popularity", -1)
            .limit(4)
        )
        related = _enrich_products(db, related_docs)
        return Response({"product": product, "related_products": related})

    def put(self, request, product_id):
        prod_oid = to_object_id(product_id)
        if not prod_oid:
            return Response({"error": "Invalid product ID."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            assert_no_mongo_operators(dict(request.data))
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.products.find_one({"_id": prod_oid})
        if not existing:
            return Response({"error": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        name = str(request.data.get("name", existing["name"])).strip()
        description = str(request.data.get("description", existing["description"])).strip()
        unit = str(request.data.get("unit", existing["unit"])).strip()
        offer_badge = str(request.data.get("offer_badge", existing.get("offer_badge", ""))).strip()

        if len(name) < 2:
            return Response({"error": "Product name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if unit not in ALLOWED_UNITS:
            return Response(
                {"error": f"Unit must be one of: {', '.join(sorted(ALLOWED_UNITS))}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cat_oid = existing["category_id"]
        if "category_id" in request.data and request.data.get("category_id"):
            cat_oid = to_object_id(str(request.data.get("category_id")))
            if not cat_oid or not db.categories.find_one({"_id": cat_oid}):
                return Response({"error": "Valid category_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        price_d128 = existing["price"]
        if "price" in request.data and request.data.get("price") not in (None, ""):
            try:
                price_dec = to_decimal(request.data.get("price"))
                if price_dec <= 0:
                    raise ValueError("Price must be greater than zero.")
                price_d128 = to_decimal128(price_dec)
            except ValueError as exc:
                return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        orig_price_d128 = existing.get("original_price")
        if "original_price" in request.data:
            raw_orig = request.data.get("original_price")
            if raw_orig in (None, "", "null"):
                orig_price_d128 = None
            else:
                try:
                    orig_price_d128 = to_decimal128(to_decimal(raw_orig))
                except ValueError as exc:
                    return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        prev_stock = int(existing.get("stock_quantity", 0))
        stock_qty = prev_stock
        if "stock_quantity" in request.data and request.data.get("stock_quantity") not in (None, ""):
            try:
                stock_qty = int(request.data.get("stock_quantity"))
                if stock_qty < 0:
                    raise ValueError()
            except (ValueError, TypeError):
                return Response(
                    {"error": "Stock quantity must be a non-negative integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        image_url = str(request.data.get("image", existing["image"])).strip() or existing["image"]
        if "image_file" in request.FILES:
            try:
                image_url = save_uploaded_image(request.FILES["image_file"], subdir="products")
            except ValueError as exc:
                return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        is_available = (
            _parse_bool(request.data.get("is_available"))
            if "is_available" in request.data
            else existing.get("is_available", True)
        )
        is_featured = (
            _parse_bool(request.data.get("is_featured"))
            if "is_featured" in request.data
            else existing.get("is_featured", False)
        )

        db.products.update_one(
            {"_id": prod_oid},
            {
                "$set": {
                    "name": name,
                    "description": description,
                    "category_id": cat_oid,
                    "price": price_d128,
                    "original_price": orig_price_d128,
                    "unit": unit,
                    "image": image_url,
                    "stock_quantity": stock_qty,
                    "is_available": is_available,
                    "is_featured": is_featured,
                    "offer_badge": offer_badge,
                    "updated_at": utcnow(),
                }
            },
        )
        updated_doc = db.products.find_one({"_id": prod_oid})

        if stock_qty != prev_stock:
            reason = str(request.data.get("stock_reason", "")).strip() or "Admin stock adjustment"
            record_stock_change(
                updated_doc,
                previous_qty=prev_stock,
                new_qty=stock_qty,
                reason=reason,
                actor=request.user.username,
                db=db,
            )

        updated = _enrich_products(db, [updated_doc])[0]
        return Response({"message": "Product updated successfully.", "product": updated})

    def delete(self, request, product_id):
        prod_oid = to_object_id(product_id)
        if not prod_oid:
            return Response({"error": "Invalid product ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.products.find_one({"_id": prod_oid})
        if not existing:
            return Response({"error": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        db.products.delete_one({"_id": prod_oid})
        return Response({"message": f"Product '{existing['name']}' deleted successfully."})


class CartValidateView(APIView):
    """Validate and refresh cart items against live MongoDB prices, availability, and stock."""

    permission_classes = [AllowAny]

    def post(self, request):
        raw_items = request.data.get("items", [])
        if not isinstance(raw_items, list):
            return Response({"error": "items must be a list."}, status=status.HTTP_400_BAD_REQUEST)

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
            return Response({"items": [], "notices": []})

        db = get_db()
        docs = list(db.products.find({"_id": {"$in": list(merged.keys())}}))
        enriched = {p["id"]: p for p in _enrich_products(db, docs)}

        valid_items = []
        notices = []
        for oid, req_qty in merged.items():
            pid = str(oid)
            prod = enriched.get(pid)
            if not prod or not prod.get("is_available", False) or int(prod.get("stock_quantity", 0)) <= 0:
                notices.append(f"{prod['name'] if prod else 'An item'} is currently unavailable and was removed from your cart.")
                continue
            avail = int(prod["stock_quantity"])
            final_qty = min(req_qty, avail)
            if final_qty < req_qty:
                notices.append(f"Quantity of {prod['name']} adjusted to available stock ({avail}).")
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

        return Response({"items": valid_items, "notices": notices})
