from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel


class Review(TimeStampedModel):
    """থাকার অভিজ্ঞতার review ও অপর পক্ষের জবাব।"""

    class Target(models.TextChoices):
        PROPERTY = "property", "বাসা ও বাড়িওয়ালা সম্পর্কে"
        TENANT = "tenant", "ভাড়াটিয়া সম্পর্কে"

    tenancy = models.ForeignKey("rentals.Tenancy", on_delete=models.CASCADE, related_name="reviews", verbose_name="ভাড়া চুক্তি")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews_written", verbose_name="লেখক")
    target = models.CharField(max_length=10, choices=Target.choices, verbose_name="কার সম্পর্কে")
    rating = models.PositiveSmallIntegerField(verbose_name="রেটিং")
    comment = models.TextField(blank=True, verbose_name="মন্তব্য")
    reply = models.TextField(blank=True, help_text="অপর পক্ষের জবাব", verbose_name="উত্তর")
    is_hidden = models.BooleanField(default=False, help_text="অ্যাডমিন চাইলে লুকাতে পারবেন", verbose_name="লুকানো")

    def __str__(self):
        return f"{self.author}: {self.rating}★ ({self.get_target_display()})"

    class Meta:
        verbose_name = "রিভিউ"
        verbose_name_plural = "রিভিউ"
        ordering = ["-created_at"]
        constraints = [
            # One review by the tenant (about the home) and one by the landlord (about the tenant).
            models.UniqueConstraint(fields=["tenancy", "target"], name="one_review_per_side"),
            models.CheckConstraint(condition=Q(rating__gte=1) & Q(rating__lte=5), name="rating_1_to_5"),
        ]


class Notification(TimeStampedModel):
    """ব্যবহারকারীর notification।"""

    class Kind(models.TextChoices):
        REQUEST_RECEIVED = "request_received", "নতুন ভাড়ার রিকোয়েস্ট এসেছে"
        REQUEST_ACCEPTED = "request_accepted", "ভাড়ার রিকোয়েস্ট গৃহীত"
        REQUEST_REJECTED = "request_rejected", "ভাড়ার রিকোয়েস্ট বাতিল"
        REQUEST_WITHDRAWN = "request_withdrawn", "ভাড়াটিয়া রিকোয়েস্ট তুলে নিয়েছেন"
        NEW_MESSAGE = "new_message", "নতুন মেসেজ"
        FORM_SUBMITTED = "form_submitted", "থানার ফরম জমা হয়েছে"
        FORM_APPROVED = "form_approved", "থানার ফরম অনুমোদিত"
        FORM_RESUBMIT = "form_resubmit", "থানার ফরম আবার দিতে হবে"
        DOCUMENT_SUBMITTED = "document_submitted", "কাগজপত্র জমা হয়েছে"
        DOCUMENT_APPROVED = "document_approved", "কাগজপত্র অনুমোদিত"
        DOCUMENT_RESUBMIT = "document_resubmit", "কাগজপত্র আবার দিতে হবে"
        BILL_CREATED = "bill_created", "নতুন বিল"
        BILL_DUE = "bill_due", "বিল বাকি"
        PAYMENT_SUBMITTED = "payment_submitted", "ভাড়াটিয়া টাকা দিয়েছেন জানিয়েছেন"
        PAYMENT_CONFIRMED = "payment_confirmed", "টাকা পাওয়া নিশ্চিত"
        PAYMENT_NOT_RECEIVED = "payment_not_received", "টাকা পাওয়া যায়নি"
        NOTICE_GIVEN = "notice_given", "বাসা ছাড়ার নোটিশ"
        TENANCY_ENDED = "tenancy_ended", "ভাড়া শেষ"
        REVIEW_RECEIVED = "review_received", "নতুন রিভিউ"
        REVIEW_REPLY = "review_reply", "রিভিউয়ের জবাব"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications", verbose_name="ব্যবহারকারী")
    kind = models.CharField(max_length=30, choices=Kind.choices, verbose_name="ধরন")
    data = models.JSONField(default=dict, blank=True, verbose_name="অতিরিক্ত তথ্য")
    read_at = models.DateTimeField(null=True, blank=True, verbose_name="পড়ার সময়")

    def __str__(self):
        return f"{self.user}: {self.get_kind_display()}"

    class Meta:
        verbose_name = "নোটিফিকেশন"
        verbose_name_plural = "নোটিফিকেশন"
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["user", "read_at"])]


class Report(TimeStampedModel):
    """ভুয়া পোস্ট, খারাপ আচরণ বা মিথ্যা review নিয়ে অভিযোগ।"""

    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reports_made", verbose_name="অভিযোগকারী")
    listing = models.ForeignKey("properties.Listing", null=True, blank=True, on_delete=models.CASCADE, related_name="reports", verbose_name="টু-লেট পোস্ট")
    review = models.ForeignKey(Review, null=True, blank=True, on_delete=models.CASCADE, related_name="reports", verbose_name="রিভিউ")
    reported_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE, related_name="reports_received", verbose_name="যার বিরুদ্ধে অভিযোগ"
    )
    reason = models.TextField(verbose_name="কারণ")
    is_resolved = models.BooleanField(default=False, verbose_name="সমাধান হয়েছে")

    def __str__(self):
        return f"{self.reporter}-এর অভিযোগ: {self.reason[:40]}"

    class Meta:
        verbose_name = "অভিযোগ"
        verbose_name_plural = "অভিযোগ"
        ordering = ["is_resolved", "-created_at"]
