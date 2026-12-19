"""Customer Portal URL routes (wishlist, cart sync, addresses, notifications, support)."""

from django.urls import path
from customers.portal_views import (
    CustomerAddressDetailView,
    CustomerAddressListCreateView,
    CustomerCartView,
    CustomerNotificationListView,
    CustomerNotificationReadAllView,
    CustomerNotificationReadView,
    CustomerSupportView,
    CustomerWishlistItemView,
    CustomerWishlistView,
)

urlpatterns = [
    path("wishlist/", CustomerWishlistView.as_view(), name="customer-wishlist"),
    path("wishlist/<str:product_id>/", CustomerWishlistItemView.as_view(), name="customer-wishlist-item"),
    path("cart/", CustomerCartView.as_view(), name="customer-cart"),
    path("addresses/", CustomerAddressListCreateView.as_view(), name="customer-addresses"),
    path("addresses/<str:addr_id>/", CustomerAddressDetailView.as_view(), name="customer-address-detail"),
    path("notifications/", CustomerNotificationListView.as_view(), name="customer-notifications"),
    path("notifications/read-all/", CustomerNotificationReadAllView.as_view(), name="customer-notifications-read-all"),
    path("notifications/<str:notification_id>/read/", CustomerNotificationReadView.as_view(), name="customer-notification-read"),
    path("support/", CustomerSupportView.as_view(), name="customer-support"),
]
