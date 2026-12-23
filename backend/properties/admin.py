from django.contrib import admin

from .models import Area, Building, Flat, Listing, ListingImage, SavedListing


@admin.register(Area)
class AreaAdmin(admin.ModelAdmin):
    list_display = ["name_bn", "name_en", "level", "parent"]
    list_filter = ["level"]
    search_fields = ["name_bn", "name_en"]
    autocomplete_fields = ["parent"]


class FlatInline(admin.TabularInline):
    model = Flat
    extra = 0


@admin.register(Building)
class BuildingAdmin(admin.ModelAdmin):
    list_display = ["name", "owner", "area", "total_floors", "created_at"]
    search_fields = ["name", "address", "owner__phone", "owner__full_name"]
    autocomplete_fields = ["owner", "area"]
    inlines = [FlatInline]


class ListingImageInline(admin.TabularInline):
    model = ListingImage
    extra = 0


@admin.action(description="নির্বাচিত পোস্ট স্থগিত করুন")
def pause_listings(modeladmin, request, queryset):
    queryset.exclude(status=Listing.Status.RENTED).update(status=Listing.Status.PAUSED)


@admin.register(Listing)
class ListingAdmin(admin.ModelAdmin):
    list_display = ["title", "flat", "rent", "tenant_type", "status", "created_at"]
    list_filter = ["status", "tenant_type"]
    search_fields = ["title", "flat__building__name", "flat__building__owner__phone"]
    raw_id_fields = ["flat"]
    inlines = [ListingImageInline]
    actions = [pause_listings]


admin.site.register(SavedListing)
