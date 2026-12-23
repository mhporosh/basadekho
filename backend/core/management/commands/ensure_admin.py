"""Create the first admin from ADMIN_PHONE and ADMIN_PASSWORD, once.

Render's free tier has no shell for createsuperuser, so the build runs this.
It does nothing when the variables are missing or that phone already exists,
so it never resets a password that was changed later.
"""
import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Create the admin user from ADMIN_PHONE / ADMIN_PASSWORD if it does not exist."

    def handle(self, *args, **opts):
        phone = os.environ.get("ADMIN_PHONE", "").strip()
        password = os.environ.get("ADMIN_PASSWORD", "")
        if not phone or not password:
            self.stdout.write("ADMIN_PHONE / ADMIN_PASSWORD not set, skipping.")
            return
        User = get_user_model()
        if User.objects.filter(phone=phone).exists():
            self.stdout.write(f"Admin {phone} already exists.")
            return
        User.objects.create_superuser(phone=phone, password=password, full_name=os.environ.get("ADMIN_NAME", "অ্যাডমিন"))
        self.stdout.write(self.style.SUCCESS(f"Admin {phone} created."))
