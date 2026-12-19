"""Django management command to seed MongoDB with FreshVeg initial data."""

from django.core.management.base import BaseCommand
from database.seed import run_seed


class Command(BaseCommand):
    help = "Seed FreshVeg MongoDB collections with categories, sample products, users, and sample orders."

    def handle(self, *args, **options):
        counts = run_seed()
        self.stdout.write(
            self.style.SUCCESS(
                f"FreshVeg seed complete -> Categories: {counts['categories']}, "
                f"Products: {counts['products']}, Users: {counts['users']}, Orders: {counts['orders']}"
            )
        )
