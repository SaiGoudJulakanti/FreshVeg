"""Role-based permission classes for FreshVeg APIs."""

from rest_framework.permissions import BasePermission


class IsAuthenticatedUser(BasePermission):
    message = "Authentication credentials were not provided or are invalid."

    def has_permission(self, request, view):
        return bool(
            request.user and getattr(request.user, "is_authenticated", False)
        )


class IsAdminRole(BasePermission):
    message = "Administrator privileges are required for this action."

    def has_permission(self, request, view):
        return bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and getattr(request.user, "role", None) == "ADMIN"
        )
