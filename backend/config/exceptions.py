"""Custom DRF exception handler ensuring consistent JSON error responses."""
from rest_framework.views import exception_handler
from rest_framework.response import Response
from rest_framework import status


def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is not None:
        detail = response.data.get("detail") if isinstance(response.data, dict) else None
        if detail and "error" not in response.data:
            response.data = {"error": str(detail), **response.data}
        return response

    return Response(
        {"error": "An unexpected server error occurred.", "detail": str(exc)},
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
