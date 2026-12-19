"""Authentication, profile, admin recovery, contact, and newsletter API views."""

import hashlib
import hmac
import re
import secrets
from datetime import timedelta, timezone
import jwt
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.mail import send_mail
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.jwt_utils import (
    create_access_token,
    create_admin_recovery_token,
    create_customer_reset_token,
    create_refresh_token,
    decode_token,
)
from accounts.permissions import IsAuthenticatedUser
from accounts.validators import (
    normalize_phone,
    validate_email,
    validate_password_strength,
    validate_phone,
    validate_pincode,
    validate_username,
)
from database.activity import create_admin_notification, create_customer_notification, get_store_settings
from database.mongo import (
    assert_no_mongo_operators,
    get_db,
    serialize_doc,
    to_object_id,
    utcnow,
)


def _build_user_payload(db, user_doc: dict) -> dict:
    customer_doc = db.customers.find_one({"user_id": user_doc["_id"]}) or {}
    return {
        "id": str(user_doc["_id"]),
        "full_name": user_doc.get("full_name", ""),
        "username": user_doc.get("username", ""),
        "email": user_doc.get("email", ""),
        "phone": user_doc.get("phone", ""),
        "role": user_doc.get("role", "CUSTOMER"),
        "is_active": bool(user_doc.get("is_active", True)),
        "address": customer_doc.get("address", ""),
        "city": customer_doc.get("city", ""),
        "state": customer_doc.get("state", ""),
        "pincode": customer_doc.get("pincode", ""),
        "created_at": serialize_doc(user_doc).get("created_at"),
    }


class RegisterView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        full_name = str(request.data.get("full_name", "")).strip()
        username = str(request.data.get("username", "")).strip().lower()
        email = str(request.data.get("email", "")).strip().lower()
        phone_raw = str(request.data.get("phone", "")).strip()
        password = str(request.data.get("password", ""))
        confirm_password = str(request.data.get("confirm_password", ""))

        errors = {}
        if len(full_name) < 2:
            errors["full_name"] = "Full name must be at least 2 characters."
        if not validate_username(username):
            errors["username"] = "Username must be 3-30 characters (letters, numbers, underscores)."
        if not validate_email(email):
            errors["email"] = "Enter a valid email address."
        if not validate_phone(phone_raw):
            errors["phone"] = "Enter a valid 10-digit mobile number."

        pw_err = validate_password_strength(password)
        if pw_err:
            errors["password"] = pw_err
        elif password != confirm_password:
            errors["confirm_password"] = "Passwords do not match."

        if errors:
            first_msg = next(iter(errors.values()))
            return Response(
                {"error": first_msg, "errors": errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        if db.users.find_one({"email": email}):
            return Response(
                {"error": "An account with this email already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if db.users.find_one({"username": username}):
            return Response(
                {"error": "This username is already taken."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = utcnow()
        user_doc = {
            "full_name": full_name,
            "username": username,
            "email": email,
            "phone": normalize_phone(phone_raw),
            "password_hash": make_password(password),
            "role": "CUSTOMER",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        try:
            result = db.users.insert_one(user_doc)
        except DuplicateKeyError:
            return Response(
                {"error": "Email or username already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user_doc["_id"] = result.inserted_id
        db.customers.insert_one(
            {
                "user_id": result.inserted_id,
                "address": "",
                "city": "",
                "state": "",
                "pincode": "",
                "created_at": now,
            }
        )

        create_admin_notification(
            "new_customer",
            f"New Customer: {full_name}",
            f"{full_name} (@{username}) registered a FreshVeg customer account.",
            link="/admin/customers",
            related_id=str(result.inserted_id),
            db=db,
        )

        return Response(
            {
                "message": "Account created successfully.",
                "access_token": create_access_token(user_doc),
                "refresh_token": create_refresh_token(user_doc),
                "user": _build_user_payload(db, user_doc),
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        identifier = str(
            request.data.get("identifier")
            or request.data.get("email")
            or request.data.get("username")
            or ""
        ).strip().lower()
        password = str(request.data.get("password", ""))

        if not identifier or not password:
            return Response(
                {"error": "Email/username and password are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        user_doc = db.users.find_one(
            {"$or": [{"email": identifier}, {"username": identifier}]}
        )
        if not user_doc or not check_password(password, user_doc.get("password_hash", "")):
            return Response(
                {"error": "Invalid credentials. Please check your email/username and password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if not user_doc.get("is_active", True):
            return Response(
                {"error": "Your account is currently deactivated. Please contact support."},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(
            {
                "message": "Login successful.",
                "access_token": create_access_token(user_doc),
                "refresh_token": create_refresh_token(user_doc),
                "user": _build_user_payload(db, user_doc),
            }
        )


class RefreshTokenView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        refresh_token = str(request.data.get("refresh_token", "")).strip()
        if not refresh_token:
            return Response(
                {"error": "Refresh token is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = decode_token(refresh_token, expected_type="refresh")
        except jwt.ExpiredSignatureError:
            return Response(
                {"error": "Refresh token expired. Please log in again."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        except jwt.InvalidTokenError:
            return Response(
                {"error": "Invalid refresh token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        user_oid = to_object_id(payload.get("sub", ""))
        if not user_oid:
            return Response(
                {"error": "Invalid token subject."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        db = get_db()
        user_doc = db.users.find_one({"_id": user_oid})
        if not user_doc or not user_doc.get("is_active", True):
            return Response(
                {"error": "User account not found or deactivated."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        if "tv" in payload and int(payload["tv"]) != int(user_doc.get("token_version", 0)):
            return Response(
                {"error": "Session expired due to password change. Please sign in again."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        return Response(
            {
                "access_token": create_access_token(user_doc),
                "refresh_token": create_refresh_token(user_doc),
            }
        )


class ProfileView(APIView):
    permission_classes = [IsAuthenticatedUser]

    def get(self, request):
        db = get_db()
        user_doc = db.users.find_one({"_id": request.user.object_id})
        if not user_doc:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"user": _build_user_payload(db, user_doc)})

    def put(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        user_doc = db.users.find_one({"_id": request.user.object_id})
        if not user_doc:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        full_name = str(request.data.get("full_name", user_doc.get("full_name", ""))).strip()
        username_raw = request.data.get("username")
        phone_raw = str(request.data.get("phone", user_doc.get("phone", ""))).strip()
        address = str(request.data.get("address", "")).strip()
        city = str(request.data.get("city", "")).strip()
        state = str(request.data.get("state", "")).strip()
        pincode = str(request.data.get("pincode", "")).strip()

        if len(full_name) < 2:
            return Response(
                {"error": "Full name must be at least 2 characters."},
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

        user_updates = {
            "full_name": full_name,
            "phone": normalize_phone(phone_raw),
            "updated_at": utcnow(),
        }

        if username_raw is not None:
            new_username = str(username_raw).strip().lower()
            if not validate_username(new_username):
                return Response(
                    {"error": "Username must be 3-30 letters, digits, or underscores."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if db.users.find_one({"_id": {"$ne": request.user.object_id}, "username": new_username}):
                return Response(
                    {"error": f"Username '{new_username}' is already taken."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user_updates["username"] = new_username

        new_password = str(request.data.get("new_password", ""))
        current_password = str(request.data.get("current_password", ""))
        if new_password:
            if not check_password(current_password, user_doc.get("password_hash", "")):
                return Response(
                    {"error": "Current password is incorrect."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            pw_err = validate_password_strength(new_password)
            if pw_err:
                return Response({"error": pw_err}, status=status.HTTP_400_BAD_REQUEST)
            user_updates["password_hash"] = make_password(new_password)

        db.users.update_one({"_id": request.user.object_id}, {"$set": user_updates})

        customer_fields = {}
        for key, val in [("address", address), ("city", city), ("state", state), ("pincode", pincode)]:
            if key in request.data:
                customer_fields[key] = val

        if customer_fields:
            db.customers.update_one(
                {"user_id": request.user.object_id},
                {
                    "$set": customer_fields,
                    "$setOnInsert": {"created_at": utcnow()},
                },
                upsert=True,
            )

        updated_user = db.users.find_one({"_id": request.user.object_id})
        if updated_user and updated_user.get("role") == "CUSTOMER":
            create_customer_notification(
                request.user.object_id,
                "account_update",
                "Account profile updated",
                "Your FreshVeg profile details were updated.",
                link="/dashboard",
                db=db,
            )
        return Response(
            {
                "message": "Profile updated successfully.",
                "user": _build_user_payload(db, updated_user),
            }
        )


class ChangePasswordView(APIView):
    """Allow an authenticated user (Customer or Admin) to change only their own password."""

    permission_classes = [IsAuthenticatedUser]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        current_password = str(request.data.get("current_password", ""))
        new_password = str(request.data.get("new_password", ""))
        confirm_password = str(request.data.get("confirm_password", ""))

        if not current_password or not new_password or not confirm_password:
            return Response(
                {"error": "Current password, new password, and confirmation are all required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        user_doc = db.users.find_one({"_id": request.user.object_id})
        if not user_doc:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)

        if not check_password(current_password, user_doc.get("password_hash", "")):
            return Response(
                {"error": "Current password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        pw_err = validate_password_strength(new_password)
        if pw_err:
            return Response({"error": pw_err}, status=status.HTTP_400_BAD_REQUEST)

        if new_password == current_password or check_password(
            new_password, user_doc.get("password_hash", "")
        ):
            return Response(
                {"error": "New password must be different from your current password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if new_password != confirm_password:
            return Response(
                {"error": "New password and confirmation do not match."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db.users.update_one(
            {"_id": request.user.object_id},
            {
                "$set": {
                    "password_hash": make_password(new_password),
                    "updated_at": utcnow(),
                },
                "$inc": {"token_version": 1},
            },
        )
        return Response({"message": "Password reset successfully."})


def _get_recovery_secret_and_digest() -> tuple[str, str]:
    secret = str(getattr(settings, "ADMIN_RECOVERY_SECRET", "") or "").strip()
    if not secret:
        return "", ""
    digest = hashlib.sha256(secret.encode("utf-8")).hexdigest()
    return secret, digest


class AdminRecoveryVerifyView(APIView):
    """Step 1: Verify existing administrator identity using ADMIN_RECOVERY_SECRET."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        configured_secret, secret_digest = _get_recovery_secret_and_digest()
        if not configured_secret:
            return Response(
                {
                    "error": "Administrator recovery is not configured on the server. Set ADMIN_RECOVERY_SECRET in backend .env."
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        identifier = str(
            request.data.get("identifier")
            or request.data.get("email")
            or request.data.get("username")
            or ""
        ).strip().lower()
        recovery_secret = str(request.data.get("recovery_secret", "")).strip()

        if not identifier or not recovery_secret:
            return Response(
                {"error": "Administrator email/username and recovery secret are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not hmac.compare_digest(recovery_secret, configured_secret):
            return Response(
                {"error": "Invalid administrator credentials or recovery secret."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        db = get_db()
        admin_doc = db.users.find_one(
            {
                "role": "ADMIN",
                "$or": [{"email": identifier}, {"username": identifier}],
            }
        )
        if not admin_doc:
            return Response(
                {"error": "Invalid administrator credentials or recovery secret."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if not admin_doc.get("is_active", True):
            return Response(
                {"error": "This administrator account is deactivated."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if secret_digest in admin_doc.get("used_recovery_digests", []):
            return Response(
                {
                    "error": (
                        "This one-time recovery secret has already been used and invalidated. "
                        "Configure a new ADMIN_RECOVERY_SECRET in backend .env to re-enable recovery."
                    )
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        recovery_token = create_admin_recovery_token(admin_doc, secret_digest)
        return Response(
            {
                "verified": True,
                "message": "Administrator identity verified. You may now set a new password.",
                "recovery_token": recovery_token,
                "admin": {
                    "username": admin_doc.get("username", ""),
                    "email": admin_doc.get("email", ""),
                    "full_name": admin_doc.get("full_name", ""),
                },
            }
        )


class AdminRecoveryResetView(APIView):
    """Step 2: Reset existing administrator password and invalidate one-time recovery secret."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        configured_secret, current_digest = _get_recovery_secret_and_digest()
        if not configured_secret:
            return Response(
                {"error": "Administrator recovery is not configured on the server."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        recovery_token = str(request.data.get("recovery_token", "")).strip()
        new_password = str(request.data.get("new_password", ""))
        confirm_password = str(request.data.get("confirm_password", ""))

        if not recovery_token or not new_password or not confirm_password:
            return Response(
                {"error": "Recovery verification token, new password, and confirmation are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = decode_token(recovery_token, expected_type="admin_recovery")
        except jwt.ExpiredSignatureError:
            return Response(
                {"error": "Recovery session expired. Please verify your recovery secret again."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        except jwt.InvalidTokenError:
            return Response(
                {"error": "Invalid recovery token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if payload.get("role") != "ADMIN" or not hmac.compare_digest(
            str(payload.get("secret_digest", "")), current_digest
        ):
            return Response(
                {"error": "Recovery token is no longer valid."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        admin_oid = to_object_id(payload.get("sub", ""))
        if not admin_oid:
            return Response({"error": "Invalid recovery subject."}, status=status.HTTP_400_BAD_REQUEST)

        pw_err = validate_password_strength(new_password)
        if pw_err:
            return Response({"error": pw_err}, status=status.HTTP_400_BAD_REQUEST)

        if new_password != confirm_password:
            return Response(
                {"error": "New password and confirmation do not match."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        admin_doc = db.users.find_one({"_id": admin_oid, "role": "ADMIN"})
        if not admin_doc or not admin_doc.get("is_active", True):
            return Response(
                {"error": "Existing active administrator account not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if current_digest in admin_doc.get("used_recovery_digests", []):
            return Response(
                {"error": "This one-time recovery secret has already been used and invalidated."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if check_password(new_password, admin_doc.get("password_hash", "")):
            return Response(
                {"error": "New password must be different from the current password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        updated = db.users.find_one_and_update(
            {
                "_id": admin_oid,
                "role": "ADMIN",
                "used_recovery_digests": {"$ne": current_digest},
            },
            {
                "$set": {
                    "password_hash": make_password(new_password),
                    "updated_at": utcnow(),
                },
                "$inc": {"token_version": 1},
                "$addToSet": {"used_recovery_digests": current_digest},
            },
            return_document=ReturnDocument.AFTER,
        )
        if not updated:
            return Response(
                {"error": "This one-time recovery secret has already been used."},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response(
            {
                "message": (
                    "Administrator password reset successfully. "
                    "This one-time recovery secret has been invalidated."
                )
            }
        )


OTP_EXPIRY_MINUTES = 5
OTP_RESEND_COOLDOWN_SECONDS = 60
OTP_MAX_ATTEMPTS = 5
OTP_MAX_REQUESTS_PER_WINDOW = 5
OTP_RATE_WINDOW_MINUTES = 15


def _as_utc(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _hash_otp(otp: str, salt: str) -> str:
    payload = f"{salt}:{otp}:{settings.JWT_SECRET}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _get_client_ip(request) -> str:
    xff = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if xff:
        return xff.split(",")[0].strip()
    return str(request.META.get("REMOTE_ADDR", "unknown")).strip()


def _check_and_record_otp_rate_limit(db, email: str, ip_addr: str) -> str | None:
    now = utcnow()
    cooldown_cutoff = now - timedelta(seconds=OTP_RESEND_COOLDOWN_SECONDS)
    window_cutoff = now - timedelta(minutes=OTP_RATE_WINDOW_MINUTES)

    email_key = f"email:{email}"
    ip_key = f"ip:{ip_addr}"

    email_doc = db.password_reset_rate_limits.find_one({"key": email_key})
    if email_doc:
        last_sent = _as_utc(email_doc.get("last_sent_at"))
        if last_sent and last_sent > cooldown_cutoff:
            remaining = max(1, int((last_sent - cooldown_cutoff).total_seconds()))
            return f"Please wait {remaining} second(s) before requesting another verification code."
        recent_hits = [t for t in email_doc.get("hits", []) if _as_utc(t) > window_cutoff]
        if len(recent_hits) >= OTP_MAX_REQUESTS_PER_WINDOW:
            return "Too many password reset requests for this email. Please try again later."
    else:
        recent_hits = []

    ip_doc = db.password_reset_rate_limits.find_one({"key": ip_key})
    if ip_doc:
        ip_hits = [t for t in ip_doc.get("hits", []) if _as_utc(t) > window_cutoff]
        if len(ip_hits) >= OTP_MAX_REQUESTS_PER_WINDOW * 2:
            return "Too many password reset requests from this network. Please try again later."
    else:
        ip_hits = []

    db.password_reset_rate_limits.update_one(
        {"key": email_key},
        {"$set": {"last_sent_at": now, "hits": recent_hits + [now]}},
        upsert=True,
    )
    db.password_reset_rate_limits.update_one(
        {"key": ip_key},
        {"$set": {"last_sent_at": now, "hits": ip_hits + [now]}},
        upsert=True,
    )
    return None


class CustomerForgotPasswordView(APIView):
    """Step 1: Generate a 6-digit OTP and email it to a registered CUSTOMER account."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        email = str(request.data.get("email", "")).strip().lower()
        if not validate_email(email):
            return Response(
                {"error": "Please enter a valid email address."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        rate_err = _check_and_record_otp_rate_limit(db, email, _get_client_ip(request))
        if rate_err:
            return Response({"error": rate_err}, status=status.HTTP_429_TOO_MANY_REQUESTS)

        customer_doc = db.users.find_one(
            {"email": email, "role": "CUSTOMER", "is_active": True}
        )
        if customer_doc:
            now = utcnow()
            # Invalidate any previous unused OTPs for this customer
            db.password_reset_otps.update_many(
                {"user_id": customer_doc["_id"], "used": False},
                {"$set": {"used": True, "invalidated_at": now}},
            )

            otp_code = f"{secrets.randbelow(1_000_000):06d}"
            otp_salt = secrets.token_hex(16)
            otp_doc = {
                "user_id": customer_doc["_id"],
                "email": email,
                "otp_salt": otp_salt,
                "otp_hash": _hash_otp(otp_code, otp_salt),
                "attempts": 0,
                "used": False,
                "created_at": now,
                "expires_at": now + timedelta(minutes=OTP_EXPIRY_MINUTES),
            }
            db.password_reset_otps.insert_one(otp_doc)

            send_mail(
                subject="FreshVeg – Password Reset Verification Code",
                message=(
                    f"Hello {customer_doc.get('full_name', 'Customer')},\n\n"
                    f"Your FreshVeg password reset verification code is: {otp_code}\n\n"
                    f"This code expires in {OTP_EXPIRY_MINUTES} minutes. "
                    "If you did not request a password reset, please ignore this email.\n\n"
                    "— FreshVeg Support"
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[email],
                fail_silently=False,
            )

        return Response(
            {
                "message": (
                    "If an account is registered with this email, "
                    "a 6-digit verification code has been sent."
                ),
                "cooldown_seconds": OTP_RESEND_COOLDOWN_SECONDS,
            }
        )


class CustomerVerifyOTPView(APIView):
    """Step 2: Verify the emailed 6-digit OTP and issue a short-lived customer reset token."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        email = str(request.data.get("email", "")).strip().lower()
        otp_code = str(request.data.get("otp", "")).strip()

        if not validate_email(email):
            return Response(
                {"error": "Please enter a valid email address."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not re.match(r"^[0-9]{6}$", otp_code):
            return Response(
                {"error": "Enter the 6-digit numeric verification code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        otp_doc = db.password_reset_otps.find_one(
            {"email": email, "used": False},
            sort=[("created_at", -1)],
        )
        if not otp_doc:
            return Response(
                {"error": "Invalid or expired verification code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = utcnow()
        expires_at = _as_utc(otp_doc.get("expires_at"))
        if not expires_at or expires_at <= now:
            db.password_reset_otps.update_one(
                {"_id": otp_doc["_id"]},
                {"$set": {"used": True, "expired_at": now}},
            )
            return Response(
                {"error": "Verification code has expired. Please request a new code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        attempts = int(otp_doc.get("attempts", 0))
        if attempts >= OTP_MAX_ATTEMPTS:
            db.password_reset_otps.update_one(
                {"_id": otp_doc["_id"]},
                {"$set": {"used": True}},
            )
            return Response(
                {"error": "Too many incorrect attempts. Please request a new verification code."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        expected_hash = _hash_otp(otp_code, otp_doc.get("otp_salt", ""))
        if not hmac.compare_digest(expected_hash, otp_doc.get("otp_hash", "")):
            new_attempts = attempts + 1
            updates = {"$inc": {"attempts": 1}}
            if new_attempts >= OTP_MAX_ATTEMPTS:
                updates["$set"] = {"used": True}
            db.password_reset_otps.update_one({"_id": otp_doc["_id"]}, updates)
            if new_attempts >= OTP_MAX_ATTEMPTS:
                return Response(
                    {"error": "Too many incorrect attempts. Please request a new verification code."},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
            remaining = OTP_MAX_ATTEMPTS - new_attempts
            return Response(
                {"error": f"Invalid verification code. {remaining} attempt(s) remaining."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user_doc = db.users.find_one(
            {"_id": otp_doc["user_id"], "role": "CUSTOMER", "is_active": True}
        )
        if not user_doc:
            return Response(
                {"error": "Invalid or expired verification code."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        jti = secrets.token_hex(16)
        db.password_reset_otps.update_one(
            {"_id": otp_doc["_id"]},
            {"$set": {"reset_token_jti": jti, "verified_at": now}},
        )

        reset_token = create_customer_reset_token(user_doc, str(otp_doc["_id"]), jti)
        return Response(
            {
                "verified": True,
                "message": "Verification code confirmed. You may now set a new password.",
                "reset_token": reset_token,
            }
        )


class CustomerResetPasswordView(APIView):
    """Step 3: Reset customer password using verified OTP reset token, invalidating OTP & sessions."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        reset_token = str(request.data.get("reset_token", "")).strip()
        new_password = str(request.data.get("new_password", ""))
        confirm_password = str(request.data.get("confirm_password", ""))

        if not reset_token or not new_password or not confirm_password:
            return Response(
                {"error": "Reset token, new password, and confirmation are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = decode_token(reset_token, expected_type="customer_password_reset")
        except jwt.ExpiredSignatureError:
            return Response(
                {"error": "Password reset session expired. Please request a new code."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        except jwt.InvalidTokenError:
            return Response(
                {"error": "Invalid password reset token."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if payload.get("role") != "CUSTOMER":
            return Response(
                {"error": "Invalid password reset token."},
                status=status.HTTP_403_FORBIDDEN,
            )

        user_oid = to_object_id(payload.get("sub", ""))
        otp_oid = to_object_id(payload.get("otp_id", ""))
        jti = str(payload.get("jti", ""))
        if not user_oid or not otp_oid or not jti:
            return Response(
                {"error": "Invalid password reset token."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        pw_err = validate_password_strength(new_password)
        if pw_err:
            return Response({"error": pw_err}, status=status.HTTP_400_BAD_REQUEST)

        if new_password != confirm_password:
            return Response(
                {"error": "New password and confirmation do not match."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        user_doc = db.users.find_one({"_id": user_oid, "role": "CUSTOMER", "is_active": True})
        if not user_doc:
            return Response(
                {"error": "Customer account not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if check_password(new_password, user_doc.get("password_hash", "")):
            return Response(
                {"error": "New password must be different from your current password."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = utcnow()
        consumed_otp = db.password_reset_otps.find_one_and_update(
            {
                "_id": otp_oid,
                "user_id": user_oid,
                "reset_token_jti": jti,
                "used": False,
                "expires_at": {"$gt": now},
            },
            {"$set": {"used": True, "consumed_at": now}},
            return_document=ReturnDocument.AFTER,
        )
        if not consumed_otp:
            return Response(
                {"error": "This verification code has already been used or has expired."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db.users.update_one(
            {"_id": user_oid, "role": "CUSTOMER"},
            {
                "$set": {
                    "password_hash": make_password(new_password),
                    "updated_at": now,
                },
                "$inc": {"token_version": 1},
            },
        )

        return Response(
            {
                "message": (
                    "Your password has been reset successfully. "
                    "Please sign in with your new password."
                )
            }
        )


class ContactView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        cfg = get_store_settings()
        return Response(
            {
                "business_email": cfg["support_email"],
                "business_phone": cfg["support_phone"],
                "business_address": cfg["business_address"],
            }
        )

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        name = str(request.data.get("name", "")).strip()
        email = str(request.data.get("email", "")).strip().lower()
        phone = str(request.data.get("phone", "")).strip()
        subject = str(request.data.get("subject", "")).strip()
        message = str(request.data.get("message", "")).strip()

        if len(name) < 2:
            return Response({"error": "Name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not validate_email(email):
            return Response({"error": "Valid email is required."}, status=status.HTTP_400_BAD_REQUEST)
        if phone and not validate_phone(phone):
            return Response({"error": "Enter a valid phone number."}, status=status.HTTP_400_BAD_REQUEST)
        if len(subject) < 3:
            return Response({"error": "Subject must be at least 3 characters."}, status=status.HTTP_400_BAD_REQUEST)
        if len(message) < 10:
            return Response({"error": "Message must be at least 10 characters."}, status=status.HTTP_400_BAD_REQUEST)

        db = get_db()
        doc = {
            "name": name,
            "email": email,
            "phone": normalize_phone(phone) if phone else "",
            "subject": subject,
            "message": message,
            "created_at": utcnow(),
        }
        res = db.contact_messages.insert_one(doc)
        doc["_id"] = res.inserted_id
        return Response(
            {
                "message": "Thank you for reaching out! Our team will respond shortly.",
                "contact": serialize_doc(doc),
            },
            status=status.HTTP_201_CREATED,
        )


class NewsletterView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        try:
            assert_no_mongo_operators(request.data)
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        email = str(request.data.get("email", "")).strip().lower()
        if not validate_email(email):
            return Response(
                {"error": "Please enter a valid email address."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        db = get_db()
        db.newsletter_subscribers.update_one(
            {"email": email},
            {"$setOnInsert": {"email": email, "created_at": utcnow()}},
            upsert=True,
        )
        return Response(
            {"message": "Subscribed to FreshVeg weekly harvest updates & offers!"},
            status=status.HTTP_201_CREATED,
        )
