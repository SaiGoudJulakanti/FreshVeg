"""Shared helpers for store settings, notifications, and inventory stock audit logs."""

from django.conf import settings as django_settings
from database.mongo import get_db, utcnow


def get_store_settings(db=None) -> dict:
    """Return store configuration from MongoDB merged with environment defaults."""
    database = get_db() if db is None else db
    doc = database.store_settings.find_one({"_id": "default"}) or {}
    return {
        "free_delivery_threshold": float(doc.get("free_delivery_threshold", 499.0)),
        "standard_delivery_charge": float(doc.get("standard_delivery_charge", 40.0)),
        "low_stock_threshold": int(doc.get("low_stock_threshold", 10)),
        "support_email": str(doc.get("support_email") or django_settings.BUSINESS_EMAIL),
        "support_phone": str(doc.get("support_phone") or django_settings.BUSINESS_PHONE),
        "business_address": str(doc.get("business_address") or django_settings.BUSINESS_ADDRESS),
        "email_alerts_enabled": bool(doc.get("email_alerts_enabled", True)),
        "low_stock_alerts_enabled": bool(doc.get("low_stock_alerts_enabled", True)),
    }


def create_admin_notification(
    notif_type: str,
    title: str,
    message: str,
    link: str = "/admin",
    related_id: str = "",
    db=None,
):
    """Insert an admin notification document without interrupting caller flows."""
    try:
        database = get_db() if db is None else db
        database.admin_notifications.insert_one(
            {
                "type": notif_type,
                "title": title,
                "message": message,
                "link": link,
                "related_id": str(related_id) if related_id else "",
                "is_read": False,
                "created_at": utcnow(),
            }
        )
    except Exception:
        pass


def create_customer_notification(
    customer_id,
    notif_type: str,
    title: str,
    message: str,
    link: str = "/orders",
    related_id: str = "",
    db=None,
):
    """Insert a customer notification document without interrupting caller flows."""
    if not customer_id:
        return
    try:
        database = get_db() if db is None else db
        database.customer_notifications.insert_one(
            {
                "customer_id": customer_id,
                "type": notif_type,
                "title": title,
                "message": message,
                "link": link,
                "related_id": str(related_id) if related_id else "",
                "is_read": False,
                "created_at": utcnow(),
            }
        )
    except Exception:
        pass


def record_stock_change(
    product_doc: dict,
    previous_qty: int,
    new_qty: int,
    reason: str,
    actor: str = "system",
    db=None,
):
    """Record an inventory adjustment entry and trigger low/out-of-stock notifications."""
    database = get_db() if db is None else db
    change = int(new_qty) - int(previous_qty)
    now = utcnow()

    database.inventory_logs.insert_one(
        {
            "product_id": product_doc["_id"],
            "product_name": product_doc.get("name", "Product"),
            "unit": product_doc.get("unit", "unit"),
            "previous_stock": int(previous_qty),
            "change": change,
            "new_stock": int(new_qty),
            "reason": reason,
            "actor": actor,
            "created_at": now,
        }
    )

    name = product_doc.get("name", "Product")
    pid = str(product_doc["_id"])
    if new_qty == 0 and previous_qty > 0:
        create_admin_notification(
            "out_of_stock",
            f"Out of Stock: {name}",
            f"{name} has reached 0 units in stock and requires restocking.",
            link="/admin/inventory",
            related_id=pid,
            db=database,
        )
    elif 0 < new_qty <= 10 and previous_qty > 10:
        create_admin_notification(
            "low_stock",
            f"Low Stock Alert: {name}",
            f"{name} is running low with only {new_qty} {product_doc.get('unit', 'units')} remaining.",
            link="/admin/inventory",
            related_id=pid,
            db=database,
        )
