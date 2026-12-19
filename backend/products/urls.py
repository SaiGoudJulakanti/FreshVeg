"""Product URL routes."""

from django.urls import path
from customers.portal_views import ProductReviewListCreateView
from products.views import CartValidateView, ProductDetailView, ProductListCreateView

urlpatterns = [
    path("", ProductListCreateView.as_view(), name="product-list-create"),
    path("validate-cart/", CartValidateView.as_view(), name="product-validate-cart"),
    path("<str:product_id>/", ProductDetailView.as_view(), name="product-detail"),
    path("<str:product_id>/reviews/", ProductReviewListCreateView.as_view(), name="product-reviews"),
]
