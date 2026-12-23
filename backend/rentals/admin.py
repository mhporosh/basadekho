from django.contrib import admin

from .models import HouseholdMember, RentRequest, Tenancy, TenantDocument, TenantForm


@admin.register(RentRequest)
class RentRequestAdmin(admin.ModelAdmin):
    list_display = ["id", "listing", "tenant", "status", "created_at"]
    list_filter = ["status"]
    raw_id_fields = ["listing", "tenant"]


@admin.register(Tenancy)
class TenancyAdmin(admin.ModelAdmin):
    list_display = ["id", "flat", "tenant", "status", "start_date", "end_date", "is_active"]
    list_filter = ["status"]
    raw_id_fields = ["flat", "tenant", "request"]
    search_fields = ["tenant__phone", "tenant__full_name", "flat__building__name"]


class HouseholdMemberInline(admin.TabularInline):
    model = HouseholdMember
    extra = 0


@admin.register(TenantForm)
class TenantFormAdmin(admin.ModelAdmin):
    list_display = ["id", "tenancy", "status", "approved_at"]
    # NID / passport stay encrypted in admin too.
    exclude = ["nid_encrypted", "passport_encrypted"]
    raw_id_fields = ["tenancy"]
    inlines = [HouseholdMemberInline]


@admin.register(TenantDocument)
class TenantDocumentAdmin(admin.ModelAdmin):
    list_display = ["id", "tenancy", "kind", "is_hard_copy", "status"]
    list_filter = ["kind", "status"]
    exclude = ["file"]  # private: reachable only by the tenant and landlord
    raw_id_fields = ["tenancy"]
