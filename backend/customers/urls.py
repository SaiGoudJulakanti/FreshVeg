"""Customer management URL routes."""

from django.urls import path
from customers.views import (
    CustomerDetailView,
    CustomerListView,
    CustomerStatusToggleView,
)

urlpatterns = [
    path("", CustomerListView.as_view(), name="customer-list"),
    path("<str:customer_id>/", CustomerDetailView.as_view(), name="customer-detail"),
    path("<str:customer_id>/status/", CustomerStatusToggleView.as_view(), name="customer-status"),
]
