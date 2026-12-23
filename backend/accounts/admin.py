from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ["-date_joined"]
    list_display = ["phone", "full_name", "is_landlord", "is_tenant", "phone_verified_at", "is_active"]
    list_filter = ["is_landlord", "is_tenant", "is_active", "is_staff"]
    search_fields = ["phone", "full_name"]
    fieldsets = (
        (None, {"fields": ("phone", "password")}),
        ("তথ্য", {"fields": ("full_name", "email", "photo", "language")}),
        ("ভূমিকা", {"fields": ("is_landlord", "is_tenant", "phone_verified_at")}),
        ("অনুমতি", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("তারিখ", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (None, {"classes": ("wide",), "fields": ("phone", "full_name", "password1", "password2")}),
    )
