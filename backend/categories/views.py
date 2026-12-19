"""Category management REST API views."""

import re
from pymongo.errors import DuplicateKeyError
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole
from database.media_utils import save_uploaded_image
from database.mongo import (
    assert_no_mongo_operators,
    escape_regex,
    get_db,
    serialize_doc,
    to_object_id,
    utcnow,
)


def _parse_bool(val, default=True):
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        return val.strip().lower() in ("true", "1", "yes", "on")
    return default


class CategoryListCreateView(APIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAdminRole()]
        return [AllowAny()]

    def get(self, request):
        db = get_db()
        include_inactive = request.query_params.get("include_inactive") == "true"
        is_admin = bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and getattr(request.user, "role", None) == "ADMIN"
        )
        search = str(request.query_params.get("search", "")).strip()

        query = {} if (include_inactive and is_admin) else {"is_active": True}
        if search:
            safe_q = escape_regex(search)
            query["$or"] = [
                {"name": {"$regex": safe_q, "$options": "i"}},
                {"description": {"$regex": safe_q, "$options": "i"}},
            ]

        cats = list(db.categories.find(query).sort("name", 1))

        # Aggregate product counts per category (storefront counts available items only)
        count_pipeline = []
        if not (include_inactive and is_admin):
            count_pipeline.append({"$match": {"is_available": True}})
        count_pipeline.append({"$group": {"_id": "$category_id", "count": {"$sum": 1}}})
        counts_cursor = db.products.aggregate(count_pipeline)
        counts_map = {str(doc["_id"]): doc["count"] for doc in counts_cursor}

        results = []
        for cat in cats:
            item = serialize_doc(cat)
            item["product_count"] = counts_map.get(item["id"], 0)
            results.append(item)

        return Response({"categories": results})

    def post(self, request):
        try:
            assert_no_mongo_operators(dict(request.data))
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        name = str(request.data.get("name", "")).strip()
        description = str(request.data.get("description", "")).strip()
        image = str(request.data.get("image", "")).strip()
        is_active = _parse_bool(request.data.get("is_active", True), True)

        if len(name) < 2:
            return Response(
                {"error": "Category name must be at least 2 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if "image_file" in request.FILES:
            try:
                image = save_uploaded_image(request.FILES["image_file"], subdir="categories")
            except ValueError as exc:
                return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.categories.find_one(
            {"name": {"$regex": f"^{escape_regex(name)}$", "$options": "i"}}
        )
        if existing:
            return Response(
                {"error": f"Category '{name}' already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        doc = {
            "name": name,
            "description": description,
            "image": image
            or "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=800&q=80",
            "is_active": is_active,
            "created_at": utcnow(),
        }
        try:
            res = db.categories.insert_one(doc)
        except DuplicateKeyError:
            return Response(
                {"error": "Category already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        doc["_id"] = res.inserted_id
        serialized = serialize_doc(doc)
        serialized["product_count"] = 0
        return Response(
            {"message": "Category created successfully.", "category": serialized},
            status=status.HTTP_201_CREATED,
        )


class CategoryDetailView(APIView):
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_permissions(self):
        if self.request.method == "GET":
            return [AllowAny()]
        return [IsAdminRole()]

    def get(self, request, category_id):
        cat_oid = to_object_id(category_id)
        if not cat_oid:
            return Response({"error": "Invalid category ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        cat = db.categories.find_one({"_id": cat_oid})
        if not cat:
            return Response({"error": "Category not found."}, status=status.HTTP_404_NOT_FOUND)

        item = serialize_doc(cat)
        item["product_count"] = db.products.count_documents({"category_id": cat_oid})
        return Response({"category": item})

    def put(self, request, category_id):
        cat_oid = to_object_id(category_id)
        if not cat_oid:
            return Response({"error": "Invalid category ID."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            assert_no_mongo_operators(dict(request.data))
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        existing = db.categories.find_one({"_id": cat_oid})
        if not existing:
            return Response({"error": "Category not found."}, status=status.HTTP_404_NOT_FOUND)

        name = str(request.data.get("name", existing["name"])).strip()
        description = str(request.data.get("description", existing.get("description", ""))).strip()
        image = str(request.data.get("image", existing.get("image", ""))).strip()
        is_active = (
            _parse_bool(request.data.get("is_active"))
            if "is_active" in request.data
            else existing.get("is_active", True)
        )

        if len(name) < 2:
            return Response(
                {"error": "Category name must be at least 2 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if "image_file" in request.FILES:
            try:
                image = save_uploaded_image(request.FILES["image_file"], subdir="categories")
            except ValueError as exc:
                return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        conflict = db.categories.find_one(
            {
                "_id": {"$ne": cat_oid},
                "name": {"$regex": f"^{re.escape(name)}$", "$options": "i"},
            }
        )
        if conflict:
            return Response(
                {"error": f"Another category named '{name}' already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db.categories.update_one(
            {"_id": cat_oid},
            {
                "$set": {
                    "name": name,
                    "description": description,
                    "image": image or existing.get("image", ""),
                    "is_active": is_active,
                }
            },
        )
        updated = serialize_doc(db.categories.find_one({"_id": cat_oid}))
        updated["product_count"] = db.products.count_documents({"category_id": cat_oid})
        return Response({"message": "Category updated successfully.", "category": updated})

    def delete(self, request, category_id):
        cat_oid = to_object_id(category_id)
        if not cat_oid:
            return Response({"error": "Invalid category ID."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        cat = db.categories.find_one({"_id": cat_oid})
        if not cat:
            return Response({"error": "Category not found."}, status=status.HTTP_404_NOT_FOUND)

        product_count = db.products.count_documents({"category_id": cat_oid})
        reassign_to = request.query_params.get("reassign_to")

        if product_count > 0:
            if not reassign_to:
                return Response(
                    {
                        "error": (
                            f"Cannot delete '{cat['name']}' because {product_count} product(s) "
                            "are assigned to it. Please reassign those products to another category first."
                        ),
                        "product_count": product_count,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            target_oid = to_object_id(reassign_to)
            if not target_oid or target_oid == cat_oid:
                return Response(
                    {"error": "Provide a valid different target category ID for reassignment."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            target_cat = db.categories.find_one({"_id": target_oid})
            if not target_cat:
                return Response(
                    {"error": "Target reassignment category not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            db.products.update_many(
                {"category_id": cat_oid},
                {"$set": {"category_id": target_oid, "updated_at": utcnow()}},
            )

        db.categories.delete_one({"_id": cat_oid})
        return Response({"message": f"Category '{cat['name']}' deleted successfully."})
