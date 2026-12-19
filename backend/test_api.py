"""Comprehensive end-to-end API and MongoDB verification suite for FreshVeg."""

import io
import os
import sys
import uuid

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
# Use an isolated test database so seeded development data stays untouched
os.environ["MONGODB_DATABASE"] = "freshveg_test"
os.environ["ALLOWED_HOSTS"] = "localhost,127.0.0.1,testserver"

import django

django.setup()

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

import database.mongo as mongo_mod
from database.seed import run_seed


def make_test_image() -> SimpleUploadedFile:
    buf = io.BytesIO()
    img = Image.new("RGB", (64, 64), color=(25, 135, 84))
    img.save(buf, format="PNG")
    buf.seek(0)
    return SimpleUploadedFile("test_veg.png", buf.read(), content_type="image/png")


def run_all_tests():
    # Reset isolated test DB
    mongo_mod._indexes_ensured = False
    client_db = mongo_mod.get_mongo_client()
    client_db.drop_database(settings.MONGODB_DATABASE)
    mongo_mod.get_db()
    seed_counts = run_seed()
    assert seed_counts["categories"] == 6, f"Expected 6 categories, got {seed_counts['categories']}"
    assert seed_counts["products"] >= 18, f"Expected >= 18 products, got {seed_counts['products']}"

    api = APIClient()

    # 1. Health check
    r = api.get("/api/health/")
    assert r.status_code == 200 and r.data["mongodb"] == "connected", r.data

    # 2. Registration & validation
    r = api.post(
        "/api/auth/register/",
        {
            "full_name": "Test Buyer",
            "username": "test_buyer_1",
            "email": "buyer1@example.com",
            "phone": "9876543211",
            "password": "Password123",
            "confirm_password": "Password123",
        },
        format="json",
    )
    assert r.status_code == 201, r.data
    buyer_token = r.data["access_token"]
    buyer_refresh = r.data["refresh_token"]

    # Duplicate email blocked
    r_dup = api.post(
        "/api/auth/register/",
        {
            "full_name": "Dup Buyer",
            "username": "test_buyer_2",
            "email": "buyer1@example.com",
            "phone": "9876543212",
            "password": "Password123",
            "confirm_password": "Password123",
        },
        format="json",
    )
    assert r_dup.status_code == 400, r_dup.data

    # Second buyer for ownership tests
    r_b2 = api.post(
        "/api/auth/register/",
        {
            "full_name": "Second Buyer",
            "username": "test_buyer_2",
            "email": "buyer2@example.com",
            "phone": "9876543213",
            "password": "Password123",
            "confirm_password": "Password123",
        },
        format="json",
    )
    assert r_b2.status_code == 201
    buyer2_token = r_b2.data["access_token"]

    # 3. Login & Refresh
    r_login = api.post(
        "/api/auth/login/",
        {"identifier": "test_buyer_1", "password": "Password123"},
        format="json",
    )
    assert r_login.status_code == 200 and r_login.data["user"]["role"] == "CUSTOMER"

    r_ref = api.post("/api/auth/refresh/", {"refresh_token": buyer_refresh}, format="json")
    assert r_ref.status_code == 200 and "access_token" in r_ref.data

    # Admin login
    r_admin = api.post(
        "/api/auth/login/",
        {"identifier": "admin@freshveg.local", "password": "Admin@1234"},
        format="json",
    )
    assert r_admin.status_code == 200 and r_admin.data["user"]["role"] == "ADMIN"
    admin_token = r_admin.data["access_token"]

    # 4. Profile GET & PUT
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")
    r_prof = api.put(
        "/api/auth/profile/",
        {
            "full_name": "Test Buyer Updated",
            "phone": "9876543211",
            "address": "10 MG Road",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pincode": "560001",
        },
        format="json",
    )
    assert r_prof.status_code == 200 and r_prof.data["user"]["city"] == "Bengaluru"

    # 4b. Change/Reset Password for Customer & Admin
    api.credentials()
    assert api.post("/api/auth/change-password/", {}, format="json").status_code in (401, 403)

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")
    # Wrong current password
    assert (
        api.post(
            "/api/auth/change-password/",
            {
                "current_password": "WrongPassword1",
                "new_password": "NewPassword123",
                "confirm_password": "NewPassword123",
            },
            format="json",
        ).status_code
        == 400
    )
    # Same as current password
    assert (
        api.post(
            "/api/auth/change-password/",
            {
                "current_password": "Password123",
                "new_password": "Password123",
                "confirm_password": "Password123",
            },
            format="json",
        ).status_code
        == 400
    )
    # Mismatched confirmation
    assert (
        api.post(
            "/api/auth/change-password/",
            {
                "current_password": "Password123",
                "new_password": "NewPassword123",
                "confirm_password": "DifferentPassword123",
            },
            format="json",
        ).status_code
        == 400
    )
    # Weak password
    assert (
        api.post(
            "/api/auth/change-password/",
            {
                "current_password": "Password123",
                "new_password": "short",
                "confirm_password": "short",
            },
            format="json",
        ).status_code
        == 400
    )
    # Valid customer password change
    r_cp = api.post(
        "/api/auth/change-password/",
        {
            "current_password": "Password123",
            "new_password": "BuyerNewPass99",
            "confirm_password": "BuyerNewPass99",
        },
        format="json",
    )
    assert r_cp.status_code == 200
    assert (
        api.post(
            "/api/auth/login/",
            {"identifier": "buyer1@example.com", "password": "Password123"},
            format="json",
        ).status_code
        == 401
    )
    r_buyer_relogin = api.post(
        "/api/auth/login/",
        {"identifier": "buyer1@example.com", "password": "BuyerNewPass99"},
        format="json",
    )
    assert r_buyer_relogin.status_code == 200
    buyer_token = r_buyer_relogin.data["access_token"]
    buyer_refresh = r_buyer_relogin.data["refresh_token"]

    # Valid admin password change
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    r_acp = api.post(
        "/api/auth/change-password/",
        {
            "current_password": "Admin@1234",
            "new_password": "AdminNewPass99",
            "confirm_password": "AdminNewPass99",
        },
        format="json",
    )
    assert r_acp.status_code == 200
    assert (
        api.post(
            "/api/auth/login/",
            {"identifier": "admin@freshveg.local", "password": "Admin@1234"},
            format="json",
        ).status_code
        == 401
    )
    assert (
        api.post(
            "/api/auth/login/",
            {"identifier": "admin@freshveg.local", "password": "AdminNewPass99"},
            format="json",
        ).status_code
        == 200
    )

    # 4c. Admin Password Recovery via ADMIN_RECOVERY_SECRET (one-time)
    api.credentials()
    orig_recovery_secret = settings.ADMIN_RECOVERY_SECRET
    try:
        # Unconfigured secret returns 503
        settings.ADMIN_RECOVERY_SECRET = ""
        assert (
            api.post(
                "/api/auth/admin-recovery/verify/",
                {"identifier": "admin@freshveg.local", "recovery_secret": "anything"},
                format="json",
            ).status_code
            == 503
        )

        # Configure one-time secret
        settings.ADMIN_RECOVERY_SECRET = "TestOneTimeRecoverySecret#99"
        # Wrong secret -> 401
        assert (
            api.post(
                "/api/auth/admin-recovery/verify/",
                {"identifier": "admin@freshveg.local", "recovery_secret": "wrong"},
                format="json",
            ).status_code
            == 401
        )
        # Customer account rejected even with valid secret -> 401
        assert (
            api.post(
                "/api/auth/admin-recovery/verify/",
                {
                    "identifier": "buyer1@example.com",
                    "recovery_secret": "TestOneTimeRecoverySecret#99",
                },
                format="json",
            ).status_code
            == 401
        )

        # Valid admin verification -> recovery_token
        r_ver = api.post(
            "/api/auth/admin-recovery/verify/",
            {
                "identifier": "admin",
                "recovery_secret": "TestOneTimeRecoverySecret#99",
            },
            format="json",
        )
        assert r_ver.status_code == 200 and r_ver.data["verified"] is True, r_ver.data
        rec_token = r_ver.data["recovery_token"]

        # Reject mismatched / weak / same-as-current passwords
        assert (
            api.post(
                "/api/auth/admin-recovery/reset/",
                {
                    "recovery_token": rec_token,
                    "new_password": "RecoveredPass123",
                    "confirm_password": "Mismatch123",
                },
                format="json",
            ).status_code
            == 400
        )
        assert (
            api.post(
                "/api/auth/admin-recovery/reset/",
                {
                    "recovery_token": rec_token,
                    "new_password": "AdminNewPass99",
                    "confirm_password": "AdminNewPass99",
                },
                format="json",
            ).status_code
            == 400
        )

        # Successful admin recovery reset
        r_rec_reset = api.post(
            "/api/auth/admin-recovery/reset/",
            {
                "recovery_token": rec_token,
                "new_password": "RecoveredAdmin#2026",
                "confirm_password": "RecoveredAdmin#2026",
            },
            format="json",
        )
        assert r_rec_reset.status_code == 200, r_rec_reset.data

        # Verify no duplicate admin account created
        db_test = mongo_mod.get_db()
        assert db_test.users.count_documents({"role": "ADMIN"}) == 1

        # Old password rejected; new password logs into Admin Portal
        assert (
            api.post(
                "/api/auth/login/",
                {"identifier": "admin@freshveg.local", "password": "AdminNewPass99"},
                format="json",
            ).status_code
            == 401
        )
        r_new_admin_login = api.post(
            "/api/auth/login/",
            {"identifier": "admin@freshveg.local", "password": "RecoveredAdmin#2026"},
            format="json",
        )
        assert (
            r_new_admin_login.status_code == 200
            and r_new_admin_login.data["user"]["role"] == "ADMIN"
        )
        admin_token = r_new_admin_login.data["access_token"]

        # One-time secret & recovery token are now invalidated
        assert (
            api.post(
                "/api/auth/admin-recovery/verify/",
                {
                    "identifier": "admin@freshveg.local",
                    "recovery_secret": "TestOneTimeRecoverySecret#99",
                },
                format="json",
            ).status_code
            == 403
        )
        assert (
            api.post(
                "/api/auth/admin-recovery/reset/",
                {
                    "recovery_token": rec_token,
                    "new_password": "AnotherPass#2026",
                    "confirm_password": "AnotherPass#2026",
                },
                format="json",
            ).status_code
            == 403
        )
    finally:
        settings.ADMIN_RECOVERY_SECRET = orig_recovery_secret

    # 4d. Customer Forgot Password (Email OTP flow - completely separate from Admin recovery)
    from datetime import timedelta
    from django.core import mail
    from django.test import override_settings
    from django.test.utils import setup_test_environment

    setup_test_environment()
    mail.outbox = []
    api.credentials()
    db_test = mongo_mod.get_db()

    with override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend"):
        # Non-existent email returns generic 200 without revealing registration
        r_unknown = api.post(
            "/api/auth/forgot-password/",
            {"email": "nobody_here@example.com"},
            format="json",
        )
        assert r_unknown.status_code == 200
        assert len(mail.outbox) == 0

        # Admin email cannot use customer OTP forgot-password
        r_adm_cust = api.post(
            "/api/auth/forgot-password/",
            {"email": "admin@freshveg.local"},
            format="json",
        )
        assert r_adm_cust.status_code == 200
        assert len(mail.outbox) == 0

        # Registered customer requests password reset -> receives 6-digit OTP in email
        r_fp = api.post(
            "/api/auth/forgot-password/",
            {"email": "buyer1@example.com"},
            format="json",
        )
        assert r_fp.status_code == 200 and "otp" not in str(r_fp.data).lower()
        assert len(mail.outbox) == 1
        sent_body = mail.outbox[0].body
        import re as _re
        otp_match = _re.search(r"\b([0-9]{6})\b", sent_body)
        assert otp_match is not None, f"No 6-digit OTP in email body: {sent_body}"
        otp_code = otp_match.group(1)

        # Verify OTP is NOT stored in plaintext in MongoDB
        otp_record = db_test.password_reset_otps.find_one(
            {"email": "buyer1@example.com", "used": False}
        )
        assert otp_record is not None and "otp" not in otp_record
        assert otp_record["otp_hash"] != otp_code

        # Immediate resend triggers rate-limit cooldown (429)
        r_cd = api.post(
            "/api/auth/forgot-password/",
            {"email": "buyer1@example.com"},
            format="json",
        )
        assert r_cd.status_code == 429

        # Incorrect OTP rejected (400)
        wrong_otp = "000000" if otp_code != "000000" else "999999"
        r_wrong = api.post(
            "/api/auth/verify-reset-otp/",
            {"email": "buyer1@example.com", "otp": wrong_otp},
            format="json",
        )
        assert r_wrong.status_code == 400

        # Test expired OTP rejection
        db_test.password_reset_otps.update_one(
            {"_id": otp_record["_id"]},
            {"$set": {"expires_at": mongo_mod.utcnow() - timedelta(minutes=1)}},
        )
        r_exp = api.post(
            "/api/auth/verify-reset-otp/",
            {"email": "buyer1@example.com", "otp": otp_code},
            format="json",
        )
        assert r_exp.status_code == 400

        # Clear rate limit for test and request fresh OTP
        db_test.password_reset_rate_limits.delete_many({})
        mail.outbox.clear()
        r_fp2 = api.post(
            "/api/auth/forgot-password/",
            {"email": "buyer1@example.com"},
            format="json",
        )
        assert r_fp2.status_code == 200 and len(mail.outbox) == 1
        otp_code2 = _re.search(r"\b([0-9]{6})\b", mail.outbox[0].body).group(1)

        # Verify valid OTP -> receives reset_token
        r_ver_otp = api.post(
            "/api/auth/verify-reset-otp/",
            {"email": "buyer1@example.com", "otp": otp_code2},
            format="json",
        )
        assert r_ver_otp.status_code == 200 and r_ver_otp.data["verified"] is True
        cust_reset_token = r_ver_otp.data["reset_token"]

        # Customer sets new password
        r_cust_reset = api.post(
            "/api/auth/reset-password/",
            {
                "reset_token": cust_reset_token,
                "new_password": "CustomerOtpPass#2026",
                "confirm_password": "CustomerOtpPass#2026",
            },
            format="json",
        )
        assert r_cust_reset.status_code == 200

        # Old JWT access & refresh tokens are now invalidated (401)
        api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")
        assert api.get("/api/auth/profile/").status_code == 401
        api.credentials()
        assert (
            api.post(
                "/api/auth/refresh/",
                {"refresh_token": buyer_refresh},
                format="json",
            ).status_code
            == 401
        )

        # Reused OTP / reset_token is rejected (400)
        assert (
            api.post(
                "/api/auth/verify-reset-otp/",
                {"email": "buyer1@example.com", "otp": otp_code2},
                format="json",
            ).status_code
            == 400
        )
        assert (
            api.post(
                "/api/auth/reset-password/",
                {
                    "reset_token": cust_reset_token,
                    "new_password": "AnotherPass#2026",
                    "confirm_password": "AnotherPass#2026",
                },
                format="json",
            ).status_code
            == 400
        )

        # Customer logs in using new password; old password fails
        assert (
            api.post(
                "/api/auth/login/",
                {"identifier": "buyer1@example.com", "password": "BuyerNewPass99"},
                format="json",
            ).status_code
            == 401
        )
        r_relogin = api.post(
            "/api/auth/login/",
            {"identifier": "buyer1@example.com", "password": "CustomerOtpPass#2026"},
            format="json",
        )
        assert r_relogin.status_code == 200
        buyer_token = r_relogin.data["access_token"]
        buyer_refresh = r_relogin.data["refresh_token"]

        # Brute-force protection: 5 wrong OTP attempts locks out OTP (429)
        db_test.password_reset_rate_limits.delete_many({})
        mail.outbox.clear()
        assert (
            api.post(
                "/api/auth/forgot-password/",
                {"email": "buyer1@example.com"},
                format="json",
            ).status_code
            == 200
        )
        otp_code3 = _re.search(r"\b([0-9]{6})\b", mail.outbox[0].body).group(1)
        bad_otp = "111111" if otp_code3 != "111111" else "222222"
        for attempt_idx in range(4):
            assert (
                api.post(
                    "/api/auth/verify-reset-otp/",
                    {"email": "buyer1@example.com", "otp": bad_otp},
                    format="json",
                ).status_code
                == 400
            )
        assert (
            api.post(
                "/api/auth/verify-reset-otp/",
                {"email": "buyer1@example.com", "otp": bad_otp},
                format="json",
            ).status_code
            == 429
        )
        # Even the right OTP is now rejected because max attempts were exceeded
        assert (
            api.post(
                "/api/auth/verify-reset-otp/",
                {"email": "buyer1@example.com", "otp": otp_code3},
                format="json",
            ).status_code
            == 400
        )

    # Restore buyer credentials for remaining tests
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")

    # 5. Unauthorized access checks (customer blocked from admin routes)
    assert api.get("/api/admin/dashboard/").status_code == 403
    assert api.get("/api/customers/").status_code == 403
    assert api.post("/api/products/", {"name": "Hack"}, format="json").status_code == 403
    assert api.post("/api/categories/", {"name": "Hack"}, format="json").status_code == 403

    # 6. Product listing, search, filter, sort, pagination, details
    api.credentials()  # public
    r_cats = api.get("/api/categories/")
    assert r_cats.status_code == 200 and len(r_cats.data["categories"]) == 6
    leafy_cat = next(c for c in r_cats.data["categories"] if c["name"] == "Leafy Vegetables")

    r_search = api.get("/api/products/?search=Tomato")
    assert r_search.status_code == 200 and any(p["name"] == "Tomato" for p in r_search.data["products"])

    r_filter = api.get(f"/api/products/?category={leafy_cat['id']}&sort=price_asc&page=1&page_size=5")
    assert r_filter.status_code == 200 and len(r_filter.data["products"]) >= 3
    prices = [p["price"] for p in r_filter.data["products"]]
    assert prices == sorted(prices), f"Prices not sorted ascending: {prices}"

    tomato = r_search.data["products"][0]
    tomato_initial_stock = tomato["stock_quantity"]
    r_detail = api.get(f"/api/products/{tomato['id']}/")
    assert r_detail.status_code == 200 and "related_products" in r_detail.data

    # 7. Order creation, server-side pricing, stock decrement, idempotency
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")
    idem_key = str(uuid.uuid4())
    order_payload = {
        "items": [{"product_id": tomato["id"], "quantity": 3}],
        "delivery_address": {
            "full_name": "Test Buyer",
            "phone": "9876543211",
            "email": "buyer1@example.com",
            "address": "10 MG Road",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pincode": "560001",
        },
        "payment_method": "COD",
        "promo_code": "FRESH10",
        "idempotency_key": idem_key,
    }
    r_ord = api.post("/api/orders/", order_payload, format="json")
    assert r_ord.status_code == 201, r_ord.data
    order_obj = r_ord.data["order"]
    assert order_obj["order_number"].startswith("FV-")
    assert order_obj["subtotal"] == round(tomato["price"] * 3, 2)
    assert order_obj["delivery_charge"] == 40.0
    assert order_obj["discount"] > 0

    # Duplicate submission with same idempotency_key returns existing order without double decrement
    r_ord_dup = api.post("/api/orders/", order_payload, format="json")
    assert r_ord_dup.status_code == 200 and r_ord_dup.data["order"]["id"] == order_obj["id"]

    # Verify stock decremented by exactly 3
    r_tomato_after = api.get(f"/api/products/{tomato['id']}/")
    assert r_tomato_after.data["product"]["stock_quantity"] == tomato_initial_stock - 3

    # 8. Order ownership protection (Buyer 2 cannot view or cancel Buyer 1's order)
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer2_token}")
    assert api.get(f"/api/orders/{order_obj['id']}/").status_code == 403
    assert api.post(f"/api/orders/{order_obj['id']}/cancel/").status_code == 403

    # 9. Buyer 1 cancels order -> stock restored
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")
    r_cancel = api.post(f"/api/orders/{order_obj['id']}/cancel/")
    assert r_cancel.status_code == 200 and r_cancel.data["order"]["order_status"] == "Cancelled"
    r_tomato_restored = api.get(f"/api/products/{tomato['id']}/")
    assert r_tomato_restored.data["product"]["stock_quantity"] == tomato_initial_stock

    # Place another order for Admin status update test
    r_ord2 = api.post(
        "/api/orders/",
        {**order_payload, "idempotency_key": str(uuid.uuid4())},
        format="json",
    )
    assert r_ord2.status_code == 201
    order2_id = r_ord2.data["order"]["id"]

    # 10. Admin operations: product CRUD + image upload, category guard, order status, customers
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")

    # Create product with uploaded image
    r_prod_create = api.post(
        "/api/products/",
        {
            "name": "Organic Kale",
            "description": "Fresh organic curly kale bunches.",
            "category_id": leafy_cat["id"],
            "price": "55.00",
            "unit": "bunch",
            "stock_quantity": "25",
            "is_available": "true",
            "image_file": make_test_image(),
        },
        format="multipart",
    )
    assert r_prod_create.status_code == 201, r_prod_create.data
    new_prod_id = r_prod_create.data["product"]["id"]
    assert r_prod_create.data["product"]["image"].startswith("/media/products/")

    # Public search immediately sees new product
    r_kale = api.get("/api/products/?search=Organic%20Kale")
    assert r_kale.status_code == 200 and len(r_kale.data["products"]) == 1

    # Delete product
    assert api.delete(f"/api/products/{new_prod_id}/").status_code == 200
    r_kale_gone = api.get("/api/products/?search=Organic%20Kale")
    assert len(r_kale_gone.data["products"]) == 0

    # Category deletion blocked when products exist, allowed with reassign_to
    r_cat_create = api.post(
        "/api/categories/",
        {"name": "Temp Herbs", "description": "Temporary test category"},
        format="json",
    )
    assert r_cat_create.status_code == 201
    temp_cat_id = r_cat_create.data["category"]["id"]
    r_temp_prod = api.post(
        "/api/products/",
        {
            "name": "Temp Basil",
            "description": "Fresh sweet basil leaves.",
            "category_id": temp_cat_id,
            "price": "30",
            "unit": "bunch",
            "stock_quantity": 10,
            "image": "https://images.unsplash.com/photo-1588879460618-9249e7d947d1?w=700",
        },
        format="json",
    )
    assert r_temp_prod.status_code == 201
    assert api.delete(f"/api/categories/{temp_cat_id}/").status_code == 400
    assert (
        api.delete(f"/api/categories/{temp_cat_id}/?reassign_to={leafy_cat['id']}").status_code
        == 200
    )
    api.delete(f"/api/products/{r_temp_prod.data['product']['id']}/")

    # Admin updates order status (including Shipped) -> customer sees updated status
    r_st = api.patch(
        f"/api/orders/{order2_id}/status/",
        {"order_status": "Shipped"},
        format="json",
    )
    assert r_st.status_code == 200 and r_st.data["order"]["order_status"] == "Shipped"

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")
    r_cust_ord = api.get(f"/api/orders/{order2_id}/")
    assert r_cust_ord.data["order"]["order_status"] == "Shipped"
    # Customer cannot cancel an already Shipped order
    assert api.post(f"/api/orders/{order2_id}/cancel/").status_code == 400

    # Admin customer management + permitted edit + deactivation check
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    r_custs = api.get("/api/customers/?search=buyer1")
    assert r_custs.status_code == 200 and len(r_custs.data["customers"]) == 1
    buyer1_id = r_custs.data["customers"][0]["id"]
    assert "password_hash" not in r_custs.data["customers"][0]

    r_cust_edit = api.put(
        f"/api/customers/{buyer1_id}/",
        {"full_name": "Buyer One Updated", "phone": "9876543211", "city": "Mysuru"},
        format="json",
    )
    assert r_cust_edit.status_code == 200
    assert r_cust_edit.data["customer"]["full_name"] == "Buyer One Updated"
    assert "password_hash" not in r_cust_edit.data["customer"]

    # Customer cannot access new admin endpoints (strict 403)
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {buyer_token}")
    assert api.get("/api/coupons/").status_code == 403
    assert api.post("/api/coupons/", {"code": "HACK10", "discount_value": 10}, format="json").status_code == 403
    assert api.get("/api/admin/deliveries/").status_code == 403
    assert api.get("/api/admin/notifications/").status_code == 403
    assert api.put(f"/api/customers/{buyer1_id}/", {"full_name": "Self"}, format="json").status_code == 403

    # Deactivate buyer1 and confirm blocked login
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert (
        api.patch(
            f"/api/customers/{buyer1_id}/status/", {"is_active": False}, format="json"
        ).status_code
        == 200
    )
    r_blocked_login = api.post(
        "/api/auth/login/",
        {"identifier": "buyer1@example.com", "password": "CustomerOtpPass#2026"},
        format="json",
    )
    assert r_blocked_login.status_code == 403

    # Storefront product visibility & search+available=false filter bugfix
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    all_prods = api.get("/api/products/?include_unavailable=true&page_size=50").data["products"]
    spinach = next(p for p in all_prods if "Spinach" in p["name"])
    assert api.put(f"/api/products/{spinach['id']}/", {"is_available": False}, format="json").status_code == 200

    api.credentials()
    public_names = [p["name"] for p in api.get("/api/products/?page_size=50").data["products"]]
    assert spinach["name"] not in public_names

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    r_filtered = api.get("/api/products/?include_unavailable=true&search=Spinach&available=false")
    assert r_filtered.status_code == 200 and len(r_filtered.data["products"]) == 1
    assert api.put(f"/api/products/{spinach['id']}/", {"is_available": True}, format="json").status_code == 200

    # Coupons CRUD + validation (valid, invalid, expired, inactive, min order, duplicate use, usage_limit, checkout & cancel rollback)
    r_cpn_create = api.post(
        "/api/coupons/",
        {
            "code": "SAVE25",
            "description": "Flat 25 off",
            "discount_type": "fixed",
            "discount_value": 25,
            "min_order_amount": 100,
            "usage_limit": 5,
            "is_active": True,
        },
        format="json",
    )
    assert r_cpn_create.status_code == 201
    cpn_id = r_cpn_create.data["coupon"]["id"]
    r_cpn_val = api.post("/api/coupons/validate/", {"code": "SAVE25", "subtotal": 200}, format="json")
    assert r_cpn_val.status_code == 200 and r_cpn_val.data["discount"] == 25.0
    assert api.post("/api/coupons/validate/", {"code": "SAVE25", "subtotal": 50}, format="json").status_code == 400
    assert api.post("/api/coupons/validate/", {"code": "NOPE999", "subtotal": 500}, format="json").status_code == 400

    # Expired coupon rejected
    r_exp_cpn = api.post(
        "/api/coupons/",
        {
            "code": "EXPIRED10",
            "discount_type": "percentage",
            "discount_value": 10,
            "expires_at": "2020-01-01",
            "is_active": True,
        },
        format="json",
    )
    assert r_exp_cpn.status_code == 201
    assert api.post("/api/coupons/validate/", {"code": "EXPIRED10", "subtotal": 300}, format="json").status_code == 400
    assert api.delete(f"/api/coupons/{r_exp_cpn.data['coupon']['id']}/").status_code == 200

    # Inactive coupon rejected
    assert api.put(f"/api/coupons/{cpn_id}/", {"is_active": False}, format="json").status_code == 200
    assert api.post("/api/coupons/validate/", {"code": "SAVE25", "subtotal": 300}, format="json").status_code == 400
    assert api.delete(f"/api/coupons/{cpn_id}/").status_code == 200

    # Usage limit, duplicate guard, checkout discounted total & cancel rollback
    r_pct_cpn = api.post(
        "/api/coupons/",
        {
            "code": "PCT10CAP",
            "description": "10% off up to 50",
            "discount_type": "percentage",
            "discount_value": 10,
            "max_discount": 50,
            "min_order_amount": 50,
            "usage_limit": 1,
            "is_active": True,
        },
        format="json",
    )
    assert r_pct_cpn.status_code == 201
    pct_cpn_id = r_pct_cpn.data["coupon"]["id"]

    # Register buyer4 and buyer5 to verify discounted order total, duplicate prevention, and global limit=1
    api.credentials()
    r_b2 = api.post(
        "/api/auth/register/",
        {
            "full_name": "Buyer Four",
            "username": "buyerfour",
            "email": "buyer4@example.com",
            "phone": "9876543244",
            "password": "Password123",
            "confirm_password": "Password123",
        },
        format="json",
    )
    assert r_b2.status_code == 201, r_b2.data
    b2_token = r_b2.data["access_token"]

    r_b3 = api.post(
        "/api/auth/register/",
        {
            "full_name": "Buyer Five",
            "username": "buyerfive",
            "email": "buyer5@example.com",
            "phone": "9876543255",
            "password": "Password123",
            "confirm_password": "Password123",
        },
        format="json",
    )
    assert r_b3.status_code == 201, r_b3.data
    b3_token = r_b3.data["access_token"]

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b2_token}")
    r_cpn_ord = api.post(
        "/api/orders/",
        {
            "items": [{"product_id": spinach["id"], "quantity": 5}],
            "delivery_address": {
                "full_name": "Buyer Four",
                "phone": "9876543244",
                "email": "buyer4@example.com",
                "address": "12 MG Road",
                "city": "Bengaluru",
                "state": "Karnataka",
                "pincode": "560001",
            },
            "payment_method": "ONLINE_SIMULATED",
            "promo_code": "PCT10CAP",
        },
        format="json",
    )
    assert r_cpn_ord.status_code == 201, r_cpn_ord.data
    cpn_ord = r_cpn_ord.data["order"]
    assert cpn_ord["promo_code"] == "PCT10CAP"
    assert float(cpn_ord["discount"]) > 0
    expected_total = round(
        float(cpn_ord["subtotal"]) + float(cpn_ord["delivery_charge"]) - float(cpn_ord["discount"]),
        2,
    )
    assert abs(float(cpn_ord["total_amount"]) - expected_total) < 0.01

    # Same customer duplicate use blocked
    assert api.post("/api/coupons/validate/", {"code": "PCT10CAP", "subtotal": 200}, format="json").status_code == 400

    # Another customer hits global usage_limit=1
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b3_token}")
    assert api.post("/api/coupons/validate/", {"code": "PCT10CAP", "subtotal": 200}, format="json").status_code == 400

    # Cancelling b2's order restores coupon usage_limit back to 0 used
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b2_token}")
    assert api.post(f"/api/orders/{cpn_ord['id']}/cancel/").status_code == 200

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    coupons_after_cancel = api.get("/api/coupons/").data["coupons"]
    pct_after = next(c for c in coupons_after_cancel if c["id"] == pct_cpn_id)
    assert pct_after["used_count"] == 0
    assert api.delete(f"/api/coupons/{pct_cpn_id}/").status_code == 200

    # Order date filtering + Delivery assignment/update
    r_ord_date = api.get("/api/orders/?start_date=2026-01-01&end_date=2026-12-31")
    assert r_ord_date.status_code == 200 and r_ord_date.data["total"] >= 1

    r_deliv_list = api.get("/api/admin/deliveries/")
    assert r_deliv_list.status_code == 200 and "summary" in r_deliv_list.data
    r_deliv_upd = api.patch(
        f"/api/orders/{order2_id}/delivery/",
        {
            "delivery_staff_name": "Ramesh Kumar",
            "delivery_staff_phone": "9988776655",
            "delivery_status": "Out for Delivery",
        },
        format="json",
    )
    assert r_deliv_upd.status_code == 200
    assert r_deliv_upd.data["order"]["delivery_status"] == "Out for Delivery"
    assert r_deliv_upd.data["order"]["order_status"] == "Out for Delivery"

    # Admin dashboard (12 KPIs + recent_customers), reports (yearly_sales), inventory (logs), notifications
    r_dash = api.get("/api/admin/dashboard/")
    assert r_dash.status_code == 200
    for k in (
        "total_products",
        "total_categories",
        "total_customers",
        "total_orders",
        "pending_orders",
        "confirmed_orders",
        "shipped_orders",
        "delivered_orders",
        "cancelled_orders",
        "total_revenue",
        "low_stock_products",
        "out_of_stock_products",
    ):
        assert k in r_dash.data["metrics"], f"Missing dashboard metric {k}"
    assert "daily_sales" in r_dash.data and "low_stock_items" in r_dash.data
    assert "recent_customers" in r_dash.data

    r_rep = api.get("/api/admin/reports/?start_date=2026-01-01&end_date=2026-12-31")
    assert r_rep.status_code == 200
    for key in (
        "daily_sales",
        "weekly_sales",
        "monthly_sales",
        "yearly_sales",
        "order_statistics",
        "product_performance",
    ):
        assert key in r_rep.data, f"Missing {key} in reports"

    r_inv = api.get("/api/admin/inventory/")
    assert r_inv.status_code == 200
    assert "logs" in r_inv.data and len(r_inv.data["logs"]) >= 1
    assert "inventory_value" in r_inv.data["summary"]

    r_notif = api.get("/api/admin/notifications/")
    assert r_notif.status_code == 200 and len(r_notif.data["notifications"]) >= 1
    first_notif_id = r_notif.data["notifications"][0]["id"]
    assert api.patch(f"/api/admin/notifications/{first_notif_id}/read/").status_code == 200
    assert api.post("/api/admin/notifications/read-all/").status_code == 200
    assert api.get("/api/admin/notifications/").data["unread_count"] == 0

    # Contact & Newsletter
    api.credentials()
    assert api.get("/api/contact/").status_code == 200
    r_contact = api.post(
        "/api/contact/",
        {
            "name": "Priya",
            "email": "priya@example.com",
            "phone": "9876543210",
            "subject": "Delivery timing",
            "message": "Do you deliver before 8 AM in Indiranagar?",
        },
        format="json",
    )
    assert r_contact.status_code == 201
    r_news = api.post("/api/newsletter/", {"email": "priya@example.com"}, format="json")
    assert r_news.status_code == 201

    # Customer Portal Upgrades: Profile username change, Wishlist, Cart sync, Addresses, Support, Reviews, Notifications, First-Order/Category Coupons, Public Offers
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b3_token}")

    # Username update + duplicate check
    assert api.put("/api/auth/profile/", {"username": "test_buyer_2"}, format="json").status_code == 400
    r_uname = api.put("/api/auth/profile/", {"username": "buyer_five_fresh"}, format="json")
    assert r_uname.status_code == 200 and r_uname.data["user"]["username"] == "buyer_five_fresh"

    # Wishlist toggle + list + remove
    r_w_add = api.post("/api/customer/wishlist/", {"product_id": spinach["id"]}, format="json")
    assert r_w_add.status_code == 200 and r_w_add.data["wishlisted"] is True
    assert spinach["id"] in api.get("/api/customer/wishlist/").data["product_ids"]
    assert api.delete(f"/api/customer/wishlist/{spinach['id']}/").status_code == 200
    assert len(api.get("/api/customer/wishlist/").data["product_ids"]) == 0

    # Cart sync + stock clamping
    r_cart_put = api.put(
        "/api/customer/cart/",
        {"items": [{"product_id": spinach["id"], "quantity": 999}]},
        format="json",
    )
    assert r_cart_put.status_code == 200 and len(r_cart_put.data["items"]) == 1
    assert r_cart_put.data["items"][0]["quantity"] == spinach["stock_quantity"]
    assert len(api.get("/api/customer/cart/").data["items"]) == 1

    # Multiple Delivery Addresses CRUD
    r_addr_c = api.post(
        "/api/customer/addresses/",
        {
            "label": "Work",
            "full_name": "Buyer Five",
            "phone": "9876543255",
            "address": "Suite 200 Green Tower",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pincode": "560002",
            "is_default": True,
        },
        format="json",
    )
    assert r_addr_c.status_code == 201
    addr_id = r_addr_c.data["address"]["id"]
    assert len(api.get("/api/customer/addresses/").data["addresses"]) >= 1
    assert (
        api.put(
            f"/api/customer/addresses/{addr_id}/",
            {"label": "Office", "city": "Pune"},
            format="json",
        ).status_code
        == 200
    )

    # First-order + Category-specific Coupon validation
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    non_leafy_prod = next(p for p in all_prods if p["category_id"] != leafy_cat["id"])
    r_cat_cpn = api.post(
        "/api/coupons/",
        {
            "code": "LEAFY20",
            "discount_type": "percentage",
            "discount_value": 20,
            "first_order_only": True,
            "category_id": leafy_cat["id"],
            "is_active": True,
        },
        format="json",
    )
    assert r_cat_cpn.status_code == 201
    leafy_cpn_id = r_cat_cpn.data["coupon"]["id"]

    # b3_token has 0 prior orders -> rejected for non-leafy category item, accepted for leafy category item
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b3_token}")
    assert (
        api.post(
            "/api/coupons/validate/",
            {"code": "LEAFY20", "items": [{"product_id": non_leafy_prod["id"], "quantity": 2}]},
            format="json",
        ).status_code
        == 400
    )
    r_leafy_ok = api.post(
        "/api/coupons/validate/",
        {"code": "LEAFY20", "items": [{"product_id": spinach["id"], "quantity": 2}]},
        format="json",
    )
    assert r_leafy_ok.status_code == 200 and r_leafy_ok.data["discount"] > 0

    # Non-purchaser cannot review spinach (403)
    assert (
        api.post(
            f"/api/products/{spinach['id']}/reviews/",
            {"rating": 5, "comment": "Never bought it!"},
            format="json",
        ).status_code
        == 403
    )

    # b3 places first order with LEAFY20 -> gets customer notification + can review spinach
    r_b3_ord = api.post(
        "/api/orders/",
        {
            "items": [{"product_id": spinach["id"], "quantity": 2}],
            "delivery_address": {
                "full_name": "Buyer Five",
                "phone": "9876543255",
                "email": "buyer5@example.com",
                "address": "Suite 200 Green Tower",
                "city": "Bengaluru",
                "state": "Karnataka",
                "pincode": "560002",
            },
            "payment_method": "COD",
            "promo_code": "LEAFY20",
        },
        format="json",
    )
    assert r_b3_ord.status_code == 201, r_b3_ord.data
    assert r_b3_ord.data["order"]["promo_code"] == "LEAFY20"

    # Second first_order_only coupon rejected now that b3 has an active order
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    r_first2 = api.post(
        "/api/coupons/",
        {"code": "FIRST15", "discount_type": "fixed", "discount_value": 15, "first_order_only": True},
        format="json",
    )
    assert r_first2.status_code == 201
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b3_token}")
    assert api.post("/api/coupons/validate/", {"code": "FIRST15", "subtotal": 200}, format="json").status_code == 400
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert api.delete(f"/api/coupons/{r_first2.data['coupon']['id']}/").status_code == 200
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b3_token}")

    # Verified purchaser review submit + edit + impersonation blocked (403)
    assert (
        api.post(
            f"/api/products/{spinach['id']}/reviews/",
            {"customer_id": "000000000000000000000001", "rating": 5, "comment": "Spoof attempt"},
            format="json",
        ).status_code
        == 403
    )
    r_rev = api.post(
        f"/api/products/{spinach['id']}/reviews/",
        {"rating": 5, "comment": "Very crisp fresh spinach leaves!"},
        format="json",
    )
    assert r_rev.status_code == 201
    r_rev_list = api.get(f"/api/products/{spinach['id']}/reviews/")
    assert r_rev_list.status_code == 200 and r_rev_list.data["review_count"] == 1

    # Customer Notifications + Support ticket
    r_cn = api.get("/api/customer/notifications/")
    assert r_cn.status_code == 200 and len(r_cn.data["notifications"]) >= 1
    assert api.patch(f"/api/customer/notifications/{r_cn.data['notifications'][0]['id']}/read/").status_code == 200
    assert api.post("/api/customer/notifications/read-all/").status_code == 200

    r_sup = api.post(
        "/api/customer/support/",
        {
            "order_number": r_b3_ord.data["order"]["order_number"],
            "subject": "Fresh delivery inquiry",
            "message": "Please call before arriving at the gate.",
        },
        format="json",
    )
    assert r_sup.status_code == 201
    assert len(api.get("/api/customer/support/").data["tickets"]) >= 1

    # Public Active Offers endpoint
    api.credentials()
    r_offers = api.get("/api/offers/")
    assert r_offers.status_code == 200
    assert any(c["code"] == "LEAFY20" for c in r_offers.data["coupons"])

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert api.delete(f"/api/coupons/{leafy_cpn_id}/").status_code == 200

    # Admin Review Moderation + 403 Customer Restriction
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b3_token}")
    assert api.get("/api/admin/reviews/").status_code == 403

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    r_adm_rev = api.get("/api/admin/reviews/")
    assert r_adm_rev.status_code == 200 and len(r_adm_rev.data["reviews"]) >= 1
    rev_id = r_adm_rev.data["reviews"][0]["id"]
    assert api.patch(f"/api/admin/reviews/{rev_id}/", {"is_visible": False}, format="json").status_code == 200

    api.credentials()
    assert api.get(f"/api/products/{spinach['id']}/reviews/").data["review_count"] == 0

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert api.delete(f"/api/admin/reviews/{rev_id}/").status_code == 200

    # Guest/Live Cart Synchronization against Admin price/availability changes
    assert api.put(f"/api/products/{spinach['id']}/", {"price": "42", "stock_quantity": 3}, format="json").status_code == 200
    api.credentials()
    r_val_cart = api.post(
        "/api/products/validate-cart/",
        {"items": [{"product_id": spinach["id"], "quantity": 10}]},
        format="json",
    )
    assert r_val_cart.status_code == 200
    assert r_val_cart.data["items"][0]["price"] == 42.0
    assert r_val_cart.data["items"][0]["quantity"] == 3
    assert len(r_val_cart.data["notices"]) == 1

    # Admin disables product -> cart validate removes it automatically
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert api.put(f"/api/products/{spinach['id']}/", {"is_available": False}, format="json").status_code == 200
    api.credentials()
    r_val_disabled = api.post(
        "/api/products/validate-cart/",
        {"items": [{"product_id": spinach["id"], "quantity": 2}]},
        format="json",
    )
    assert r_val_disabled.status_code == 200 and len(r_val_disabled.data["items"]) == 0

    # Store Settings API (admin-only edit, 403 for customers, reflected publicly)
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {b3_token}")
    assert api.get("/api/admin/settings/").status_code == 403
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert api.get("/api/admin/settings/").status_code == 200
    r_set_upd = api.put(
        "/api/admin/settings/",
        {"free_delivery_threshold": 599, "standard_delivery_charge": 35, "low_stock_threshold": 12},
        format="json",
    )
    assert r_set_upd.status_code == 200
    api.credentials()
    r_pub_set = api.get("/api/settings/public/")
    assert r_pub_set.status_code == 200
    assert r_pub_set.data["settings"]["free_delivery_threshold"] == 599.0

    # Inactive category hides its products from storefront
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert api.put(f"/api/products/{spinach['id']}/", {"is_available": True}, format="json").status_code == 200
    assert api.put(f"/api/categories/{leafy_cat['id']}/", {"is_active": False}, format="json").status_code == 200
    api.credentials()
    assert spinach["name"] not in [p["name"] for p in api.get("/api/products/?page_size=50").data["products"]]
    assert api.get(f"/api/products/{spinach['id']}/").status_code == 404
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
    assert api.put(f"/api/categories/{leafy_cat['id']}/", {"is_active": True}, format="json").status_code == 200

    # Cleanup test database and uploaded test file
    client_db.drop_database(settings.MONGODB_DATABASE)
    uploaded_path = settings.MEDIA_ROOT / r_prod_create.data["product"]["image"].lstrip("/media/")
    if uploaded_path.exists():
        uploaded_path.unlink()

    print("ALL_E2E_API_TESTS_PASSED")


if __name__ == "__main__":
    run_all_tests()
