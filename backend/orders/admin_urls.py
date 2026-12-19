"""Admin-level URL routes for dashboard, reports, and inventory."""

from django.urls import path
from customers.portal_views import AdminReviewDetailView, AdminReviewListView, AdminSettingsView
from orders.extra_views import (
    AdminDeliveryListView,
    AdminNotificationListView,
    AdminNotificationReadAllView,
    AdminNotificationReadView,
)
from orders.views import AdminDashboardView, AdminInventoryView, AdminReportsView

urlpatterns = [
    path("dashboard/", AdminDashboardView.as_view(), name="admin-dashboard"),
    path("reports/", AdminReportsView.as_view(), name="admin-reports"),
    path("inventory/", AdminInventoryView.as_view(), name="admin-inventory"),
    path("deliveries/", AdminDeliveryListView.as_view(), name="admin-deliveries"),
    path("notifications/", AdminNotificationListView.as_view(), name="admin-notifications"),
    path("notifications/read-all/", AdminNotificationReadAllView.as_view(), name="admin-notifications-read-all"),
    path("notifications/<str:notification_id>/read/", AdminNotificationReadView.as_view(), name="admin-notification-read"),
    path("reviews/", AdminReviewListView.as_view(), name="admin-reviews"),
    path("reviews/<str:review_id>/", AdminReviewDetailView.as_view(), name="admin-review-detail"),
    path("settings/", AdminSettingsView.as_view(), name="admin-settings"),
]
