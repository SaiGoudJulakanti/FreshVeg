"""Coupon URL routes."""

from django.urls import path
from orders.extra_views import CouponDetailView, CouponListCreateView, CouponValidateView

urlpatterns = [
    path("", CouponListCreateView.as_view(), name="coupon-list-create"),
    path("validate/", CouponValidateView.as_view(), name="coupon-validate"),
    path("<str:coupon_id>/", CouponDetailView.as_view(), name="coupon-detail"),
]
