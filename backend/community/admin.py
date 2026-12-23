from django.contrib import admin

from properties.models import Listing

from .models import Notification, Report, Review


@admin.action(description="লুকান")
def hide_reviews(modeladmin, request, queryset):
    queryset.update(is_hidden=True)


@admin.action(description="আবার দেখান")
def unhide_reviews(modeladmin, request, queryset):
    queryset.update(is_hidden=False)


@admin.register(Review)
class ReviewAdmin(admin.ModelAdmin):
    list_display = ["id", "tenancy", "author", "target", "rating", "is_hidden", "created_at"]
    list_filter = ["target", "rating", "is_hidden"]
    search_fields = ["comment", "author__phone", "author__full_name"]
    raw_id_fields = ["tenancy", "author"]
    actions = [hide_reviews, unhide_reviews]


@admin.action(description="সমাধান হয়েছে চিহ্ন দিন")
def resolve(modeladmin, request, queryset):
    queryset.update(is_resolved=True)


@admin.action(description="অভিযুক্ত review লুকান ও সমাধান করুন")
def hide_reported_review(modeladmin, request, queryset):
    Review.objects.filter(reports__in=queryset).update(is_hidden=True)
    queryset.update(is_resolved=True)


@admin.action(description="অভিযুক্ত পোস্ট স্থগিত করুন ও সমাধান করুন")
def pause_reported_listing(modeladmin, request, queryset):
    Listing.objects.filter(reports__in=queryset).exclude(status=Listing.Status.RENTED).update(
        status=Listing.Status.PAUSED
    )
    queryset.update(is_resolved=True)


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ["id", "reporter", "listing", "review", "reported_user", "is_resolved", "created_at"]
    list_filter = ["is_resolved"]
    raw_id_fields = ["reporter", "listing", "review", "reported_user"]
    actions = [resolve, hide_reported_review, pause_reported_listing]


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "kind", "read_at", "created_at"]
    list_filter = ["kind"]
    raw_id_fields = ["user"]
