"""JWT token generation and verification utilities for FreshVeg."""

from datetime import datetime, timedelta, timezone
import secrets
import jwt
from django.conf import settings


def create_access_token(user_doc: dict) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_doc["_id"]),
        "username": user_doc["username"],
        "role": user_doc["role"],
        "tv": int(user_doc.get("token_version", 0)),
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.JWT_ACCESS_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(user_doc: dict) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_doc["_id"]),
        "tv": int(user_doc.get("token_version", 0)),
        "type": "refresh",
        "iat": now,
        "exp": now + timedelta(days=settings.JWT_REFRESH_DAYS),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_admin_recovery_token(user_doc: dict, secret_digest: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_doc["_id"]),
        "role": "ADMIN",
        "secret_digest": secret_digest,
        "jti": secrets.token_hex(16),
        "type": "admin_recovery",
        "iat": now,
        "exp": now + timedelta(minutes=10),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_customer_reset_token(user_doc: dict, otp_id: str, jti: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_doc["_id"]),
        "role": "CUSTOMER",
        "otp_id": otp_id,
        "jti": jti,
        "type": "customer_password_reset",
        "iat": now,
        "exp": now + timedelta(minutes=5),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str, expected_type: str = "access") -> dict:
    payload = jwt.decode(
        token,
        settings.JWT_SECRET,
        algorithms=[settings.JWT_ALGORITHM],
    )
    if expected_type and payload.get("type") != expected_type:
        raise jwt.InvalidTokenError("Invalid token type.")
    return payload
