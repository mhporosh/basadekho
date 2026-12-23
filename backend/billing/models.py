from decimal import Decimal

from django.db import models
from django.db.models import Sum

from core.dates import first_of_month
from core.models import TimeStampedModel
from core.uploads import meter_photo


class BillType(models.TextChoices):
    RENT = "rent", "বাসা ভাড়া"
    GAS = "gas", "গ্যাস বিল"
    WATER = "water", "পানির বিল"
    ELECTRICITY = "electricity", "কারেন্ট বিল"
    WASTE = "waste", "ময়লার বিল"
    LIFT = "lift", "লিফট বিল"
    GUARD = "guard", "গার্ড বিল"
    OTHER = "other", "অন্যান্য"


class RecurringCharge(TimeStampedModel):
    """প্রতি মাসের নির্দিষ্ট বিল।"""

    tenancy = models.ForeignKey("rentals.Tenancy", on_delete=models.CASCADE, related_name="recurring_charges", verbose_name="ভাড়া চুক্তি")
    bill_type = models.CharField(max_length=15, choices=BillType.choices, verbose_name="বিলের ধরন")
    amount = models.DecimalField(max_digits=10, decimal_places=2, verbose_name="টাকার পরিমাণ")

    def __str__(self):
        return f"{self.get_bill_type_display()} ৳{self.amount}, {self.tenancy}"

    class Meta:
        verbose_name = "মাসিক নির্দিষ্ট বিল"
        verbose_name_plural = "মাসিক নির্দিষ্ট বিল"
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["tenancy", "bill_type"], name="unique_recurring_charge_type"),
        ]


class Bill(TimeStampedModel):
    """এক মাসের এক ধরনের বিল।"""

    class Status(models.TextChoices):
        UNPAID = "unpaid", "বাকি"
        PARTIAL = "partial", "আংশিক"
        PAID = "paid", "পরিশোধিত"

    tenancy = models.ForeignKey("rentals.Tenancy", on_delete=models.CASCADE, related_name="bills", verbose_name="ভাড়া চুক্তি")
    bill_type = models.CharField(max_length=15, choices=BillType.choices, verbose_name="বিলের ধরন")
    month = models.DateField(help_text="সবসময় মাসের ১ তারিখ", verbose_name="মাস")
    label = models.CharField(max_length=150, blank=True, verbose_name="বিলের নাম")
    amount = models.DecimalField(max_digits=10, decimal_places=2, verbose_name="টাকার পরিমাণ")
    due_date = models.DateField(verbose_name="শেষ তারিখ")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.UNPAID, verbose_name="অবস্থা")
    meter_photo = models.ImageField(upload_to=meter_photo, blank=True, verbose_name="মিটারের ছবি")

    def __str__(self):
        return f"{self.label or self.get_bill_type_display()} ({self.month:%m/%Y}), {self.tenancy}"

    class Meta:
        verbose_name = "বিল"
        verbose_name_plural = "বিল"
        ordering = ["-month", "bill_type"]
        constraints = [
            models.UniqueConstraint(fields=["tenancy", "bill_type", "month"], name="one_bill_per_type_per_month"),
        ]
        indexes = [models.Index(fields=["status", "due_date"])]

    def save(self, *args, **kwargs):
        self.month = first_of_month(self.month)
        super().save(*args, **kwargs)

    def confirmed_total(self):
        total = self.payments.filter(status=Payment.Status.CONFIRMED).aggregate(s=Sum("amount"))["s"]
        return total or Decimal("0")

    def refresh_status(self, save=True):
        """Only payments the landlord confirmed count (design §7)."""
        paid = self.confirmed_total()
        if paid >= self.amount:
            self.status = self.Status.PAID
        elif paid > 0:
            self.status = self.Status.PARTIAL
        else:
            self.status = self.Status.UNPAID
        if save:
            self.save(update_fields=["status", "updated_at"])
        return self.status


class Payment(TimeStampedModel):
    """বিলের টাকা জমা ও বাড়িওয়ালার নিশ্চিতকরণ।"""

    class Method(models.TextChoices):
        CASH = "cash", "নগদ টাকা"
        BKASH = "bkash", "বিকাশ"
        NAGAD = "nagad", "নগদ (অ্যাপ)"
        BANK = "bank", "ব্যাংক"

    class Status(models.TextChoices):
        PENDING = "pending", "নিশ্চিত হওয়া বাকি"
        CONFIRMED = "confirmed", "নিশ্চিত"
        NOT_RECEIVED = "not_received", "পাওয়া যায়নি"

    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="payments", verbose_name="বিল")
    amount = models.DecimalField(max_digits=10, decimal_places=2, verbose_name="টাকার পরিমাণ")
    method = models.CharField(max_length=10, choices=Method.choices, default=Method.CASH, verbose_name="পেমেন্টের মাধ্যম")
    transaction_id = models.CharField(max_length=100, blank=True, verbose_name="ট্রানজেকশন আইডি")
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.PENDING, verbose_name="অবস্থা")
    paid_at = models.DateTimeField(verbose_name="পরিশোধের সময়")
    confirmed_at = models.DateTimeField(null=True, blank=True, verbose_name="নিশ্চিত করার সময়")

    def __str__(self):
        return f"৳{self.amount} ({self.get_method_display()}), {self.bill}"

    class Meta:
        verbose_name = "পেমেন্ট"
        verbose_name_plural = "পেমেন্ট"
        ordering = ["-paid_at", "-id"]
