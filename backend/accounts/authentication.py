"""Custom DRF authentication class backed by PyJWT and MongoDB users."""

import jwt
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed

from accounts.jwt_utils import decode_token
from database.mongo import get_db, to_object_id


class MongoUser:
    """Authenticated user representation backed by a MongoDB user document."""

    def __init__(self, doc: dict):
        self.doc = doc
        self.object_id = doc["_id"]
        self.id = str(doc["_id"])
        self.full_name = doc.get("full_name", "")
        self.username = doc.get("username", "")
        self.email = doc.get("email", "")
        self.phone = doc.get("phone", "")
        self.role = doc.get("role", "CUSTOMER")
        self.is_active = bool(doc.get("is_active", True))
        self.is_authenticated = True

    @property
    def is_admin(self) -> bool:
        return self.role == "ADMIN"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "full_name": self.full_name,
            "username": self.username,
            "email": self.email,
            "phone": self.phone,
            "role": self.role,
            "is_active": self.is_active,
        }


class MongoJWTAuthentication(BaseAuthentication):
    """Authenticate HTTP requests via Authorization: Bearer <access_token>."""

    keyword = "Bearer"

    def authenticate(self, request):
        auth_header = request.META.get("HTTP_AUTHORIZATION", "")
        if not auth_header:
            return None

        parts = auth_header.split()
        if len(parts) != 2 or parts[0].lower() != self.keyword.lower():
            return None

        token = parts[1]
        try:
            payload = decode_token(token, expected_type="access")
        except jwt.ExpiredSignatureError as exc:
            raise AuthenticationFailed("Access token has expired.") from exc
        except jwt.InvalidTokenError as exc:
            raise AuthenticationFailed("Invalid authentication token.") from exc

        user_oid = to_object_id(payload.get("sub", ""))
        if not user_oid:
            raise AuthenticationFailed("Invalid token subject.")

        db = get_db()
        user_doc = db.users.find_one({"_id": user_oid})
        if not user_doc:
            raise AuthenticationFailed("User account not found.")
        if not user_doc.get("is_active", True):
            raise AuthenticationFailed("User account is deactivated.")
        if "tv" in payload and int(payload["tv"]) != int(user_doc.get("token_version", 0)):
            raise AuthenticationFailed("Session expired due to password change. Please sign in again.")

        return (MongoUser(user_doc), token)

    def authenticate_header(self, request):
        return self.keyword
