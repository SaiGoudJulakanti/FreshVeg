"""Root URL configuration for FreshVeg backend."""

from django.conf import settings
from django.conf.urls.static import static
from django.urls import include, path
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.views import ContactView, NewsletterView
from customers.portal_views import PublicOffersView, PublicStoreSettingsView
from database.mongo import get_db


class HealthCheckView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        try:
            db = get_db()
            db.command("ping")
            return Response(
                {
                    "status": "ok",
                    "database": settings.MONGODB_DATABASE,
                    "mongodb": "connected",
                }
            )
        except Exception as exc:
            return Response(
                {"status": "error", "mongodb": "disconnected", "detail": str(exc)},
                status=503,
            )


urlpatterns = [
    path("api/health", HealthCheckView.as_view(), name="health-check-no-slash"),
    path("api/health/", HealthCheckView.as_view(), name="health-check"),
    path("api/auth/", include("accounts.urls")),
    path("api/products/", include("products.urls")),
    path("api/categories/", include("categories.urls")),
    path("api/orders/", include("orders.urls")),
    path("api/coupons/", include("orders.coupon_urls")),
    path("api/offers/", PublicOffersView.as_view(), name="public-offers"),
    path("api/settings/public/", PublicStoreSettingsView.as_view(), name="public-store-settings"),
    path("api/customer/", include("customers.portal_urls")),
    path("api/customers/", include("customers.urls")),
    path("api/admin/", include("orders.admin_urls")),
    path("api/contact/", ContactView.as_view(), name="contact"),
    path("api/newsletter/", NewsletterView.as_view(), name="newsletter"),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
