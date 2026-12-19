"""Category URL routes."""

from django.urls import path
from categories.views import CategoryDetailView, CategoryListCreateView

urlpatterns = [
    path("", CategoryListCreateView.as_view(), name="category-list-create"),
    path("<str:category_id>/", CategoryDetailView.as_view(), name="category-detail"),
]
