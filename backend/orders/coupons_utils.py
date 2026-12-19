"""Server-side coupon validation and discount calculation utilities."""

from datetime import timezone
from decimal import Decimal, ROUND_HALF_UP
from database.mongo import to_decimal, utcnow


def _as_utc(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def evaluate_coupon(
    db, code: str, subtotal: Decimal, customer_id=None, items: list | None = None
) -> tuple[Decimal, dict | None]:
    """Validate a coupon code against MongoDB rules and return (discount_amount, coupon_doc)."""
    clean_code = str(code or "").strip().upper()
    if not clean_code:
        return Decimal("0.00"), None

    if customer_id is not None:
        prior_use = db.orders.find_one(
            {
                "customer_id": customer_id,
                "promo_code": clean_code,
                "order_status": {"$ne": "Cancelled"},
            },
            {"_id": 1},
        )
        if prior_use:
            raise ValueError(
                f"You have already used promo code '{clean_code}' on an active order."
            )

    coupon = db.coupons.find_one({"code": clean_code})
    if not coupon:
        # Backward-compatible default if coupons collection has not been seeded yet
        if clean_code == "FRESH10" and db.coupons.count_documents({}) == 0:
            disc = min(
                (subtotal * Decimal("0.10")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
                Decimal("100.00"),
            )
            return disc, None
        raise ValueError(f"Coupon '{clean_code}' is not valid.")

    if not coupon.get("is_active", True):
        raise ValueError(f"Coupon '{clean_code}' is currently inactive.")

    now = utcnow()
    expires_at = _as_utc(coupon.get("expires_at"))
    if expires_at and expires_at <= now:
        raise ValueError(f"Coupon '{clean_code}' has expired.")

    if coupon.get("first_order_only") and customer_id is not None:
        any_prior_order = db.orders.find_one(
            {"customer_id": customer_id, "order_status": {"$ne": "Cancelled"}},
            {"_id": 1},
        )
        if any_prior_order:
            raise ValueError(
                f"Promo code '{clean_code}' is valid for your first FreshVeg order only."
            )

    min_order = to_decimal(coupon.get("min_order_amount", 0))
    if subtotal < min_order:
        raise ValueError(
            f"Minimum order amount of ₹{min_order} is required to use '{clean_code}'."
        )

    usage_limit = coupon.get("usage_limit")
    used_count = int(coupon.get("used_count", 0))
    if usage_limit is not None and used_count >= int(usage_limit):
        raise ValueError(f"Coupon '{clean_code}' has reached its maximum usage limit.")

    discount_base = subtotal
    target_cat_oid = coupon.get("category_id")
    if target_cat_oid is not None:
        if items is None:
            raise ValueError(
                f"Coupon '{clean_code}' applies to a specific category; provide cart items to validate."
            )
        cat_subtotal = sum(
            (to_decimal(it.get("line_total", 0)) for it in items if it.get("category_id") == target_cat_oid),
            Decimal("0.00"),
        )
        if cat_subtotal <= 0:
            cat_doc = db.categories.find_one({"_id": target_cat_oid}, {"name": 1})
            cat_label = cat_doc.get("name", "selected category") if cat_doc else "selected category"
            raise ValueError(
                f"Coupon '{clean_code}' is valid only for products in '{cat_label}'."
            )
        discount_base = cat_subtotal

    dtype = coupon.get("discount_type", "percentage")
    dval = to_decimal(coupon.get("discount_value", 0))
    if dtype == "percentage":
        discount = (discount_base * dval / Decimal("100")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        max_disc = coupon.get("max_discount")
        if max_disc is not None:
            max_disc_dec = to_decimal(max_disc)
            if max_disc_dec > 0:
                discount = min(discount, max_disc_dec)
    else:
        discount = min(discount_base, dval).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    return max(Decimal("0.00"), min(subtotal, discount)), coupon
