"""
MongoDB integration layer using PyMongo.

Provides singleton database connection, ObjectId validation, Decimal128
currency helpers, index initialization, and query-injection sanitization.
"""

import re
import threading
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from bson import ObjectId
from bson.decimal128 import Decimal128
from bson.errors import InvalidId
from django.conf import settings
from pymongo import ASCENDING, DESCENDING, MongoClient

_client_lock = threading.Lock()
_client = None
_indexes_ensured = False


def get_mongo_client() -> MongoClient:
    """Return a thread-safe singleton PyMongo client."""
    global _client
    if _client is None:
        with _client_lock:
            if _client is None:
                _client = MongoClient(
                    settings.MONGODB_URI,
                    serverSelectionTimeoutMS=5000,
                )
    return _client


def get_db():
    """Return the configured FreshVeg MongoDB database and ensure indexes once."""
    global _indexes_ensured
    client = get_mongo_client()
    db = client[settings.MONGODB_DATABASE]
    if not _indexes_ensured:
        with _client_lock:
            if not _indexes_ensured:
                ensure_indexes(db)
                _indexes_ensured = True
    return db


def ensure_indexes(db=None):
    """Create indexes required for FreshVeg collections."""
    if db is None:
        db = get_mongo_client()[settings.MONGODB_DATABASE]

    # users
    db.users.create_index([("email", ASCENDING)], unique=True, name="idx_users_email")
    db.users.create_index([("username", ASCENDING)], unique=True, name="idx_users_username")
    db.users.create_index([("role", ASCENDING)], name="idx_users_role")

    # customers
    db.customers.create_index([("user_id", ASCENDING)], unique=True, name="idx_customers_user_id")

    # categories
    db.categories.create_index([("name", ASCENDING)], unique=True, name="idx_categories_name")

    # products
    db.products.create_index([("name", ASCENDING)], name="idx_products_name")
    db.products.create_index([("category_id", ASCENDING)], name="idx_products_category")
    db.products.create_index([("is_available", ASCENDING)], name="idx_products_available")
    db.products.create_index([("price", ASCENDING)], name="idx_products_price")
    db.products.create_index([("popularity", DESCENDING)], name="idx_products_popularity")

    # orders
    db.orders.create_index([("order_number", ASCENDING)], unique=True, name="idx_orders_number")
    db.orders.create_index([("customer_id", ASCENDING)], name="idx_orders_customer")
    db.orders.create_index([("order_status", ASCENDING)], name="idx_orders_status")
    db.orders.create_index([("created_at", DESCENDING)], name="idx_orders_created")
    db.orders.create_index(
        [("idempotency_key", ASCENDING)],
        unique=True,
        sparse=True,
        name="idx_orders_idempotency",
    )

    # contact_messages & newsletter
    db.contact_messages.create_index([("created_at", DESCENDING)], name="idx_contact_created")
    db.newsletter_subscribers.create_index([("email", ASCENDING)], unique=True, name="idx_newsletter_email")

    # customer password reset OTPs & rate limits
    db.password_reset_otps.create_index([("email", ASCENDING), ("created_at", DESCENDING)], name="idx_otp_email_created")
    db.password_reset_otps.create_index([("expires_at", ASCENDING)], name="idx_otp_expires")
    db.password_reset_rate_limits.create_index([("key", ASCENDING)], unique=True, name="idx_otp_rate_key")

    # coupons, inventory logs & admin notifications
    db.coupons.create_index([("code", ASCENDING)], unique=True, name="idx_coupons_code")
    db.coupons.create_index([("is_active", ASCENDING)], name="idx_coupons_active")
    db.inventory_logs.create_index([("product_id", ASCENDING), ("created_at", DESCENDING)], name="idx_inv_prod_created")
    db.inventory_logs.create_index([("created_at", DESCENDING)], name="idx_inv_created")
    db.admin_notifications.create_index([("is_read", ASCENDING), ("created_at", DESCENDING)], name="idx_notif_read_created")

    # customer portal collections
    db.wishlists.create_index([("user_id", ASCENDING)], unique=True, name="idx_wishlists_user")
    db.carts.create_index([("user_id", ASCENDING)], unique=True, name="idx_carts_user")
    db.customer_addresses.create_index([("user_id", ASCENDING), ("is_default", DESCENDING)], name="idx_cust_addr_user")
    db.customer_notifications.create_index(
        [("customer_id", ASCENDING), ("is_read", ASCENDING), ("created_at", DESCENDING)],
        name="idx_cust_notif_read_created",
    )
    db.product_reviews.create_index(
        [("product_id", ASCENDING), ("customer_id", ASCENDING)],
        unique=True,
        name="idx_prod_reviews_unique",
    )
    db.product_reviews.create_index([("product_id", ASCENDING), ("created_at", DESCENDING)], name="idx_prod_reviews_prod")
    db.support_requests.create_index([("customer_id", ASCENDING), ("created_at", DESCENDING)], name="idx_support_cust_created")


def utcnow() -> datetime:
    """Return timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def to_object_id(value) -> ObjectId | None:
    """Safely convert a string or ObjectId into ObjectId, returning None if invalid."""
    if isinstance(value, ObjectId):
        return value
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return ObjectId(value.strip())
    except (InvalidId, TypeError):
        return None


def to_decimal(value, default="0.00") -> Decimal:
    """Convert numeric, string, or Decimal128 input to quantized 2-dp Decimal."""
    if isinstance(value, Decimal128):
        return value.to_decimal().quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if value is None or value == "":
        return Decimal(default).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid monetary value: {value}") from exc


def to_decimal128(value) -> Decimal128:
    """Convert numeric/Decimal/string input to BSON Decimal128 with 2 decimal places."""
    return Decimal128(to_decimal(value))


def decimal_to_float(value) -> float:
    """Convert Decimal128 or Decimal to float rounded to 2 decimal places."""
    return float(to_decimal(value))


def escape_regex(text: str) -> str:
    """Escape regex metacharacters to prevent MongoDB regex injection."""
    return re.escape(text.strip())


def assert_no_mongo_operators(payload):
    """Reject dicts containing MongoDB operator keys starting with '$'."""
    if isinstance(payload, dict):
        for k, v in payload.items():
            if isinstance(k, str) and (k.startswith("$") or "." in k):
                raise ValueError(f"Disallowed key in input: {k}")
            assert_no_mongo_operators(v)
    elif isinstance(payload, list):
        for item in payload:
            assert_no_mongo_operators(item)


def serialize_value(val):
    """Recursively convert MongoDB BSON types into JSON-serializable Python types."""
    if isinstance(val, ObjectId):
        return str(val)
    if isinstance(val, Decimal128):
        return float(val.to_decimal().quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    if isinstance(val, Decimal):
        return float(val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    if isinstance(val, datetime):
        if val.tzinfo is None:
            val = val.replace(tzinfo=timezone.utc)
        return val.isoformat()
    if isinstance(val, list):
        return [serialize_value(item) for item in val]
    if isinstance(val, dict):
        out = {}
        for k, v in val.items():
            if k == "_id":
                out["id"] = str(v)
            else:
                out[k] = serialize_value(v)
        return out
    return val


def serialize_doc(doc: dict | None) -> dict | None:
    """Convert a MongoDB document into a JSON-friendly dictionary with `id`."""
    if doc is None:
        return None
    return serialize_value(doc)
