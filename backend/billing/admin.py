from django.contrib import admin

from .models import Bill, Payment, RecurringCharge


class PaymentInline(admin.TabularInline):
    model = Payment
    extra = 0


@admin.register(Bill)
class BillAdmin(admin.ModelAdmin):
    list_display = ["id", "tenancy", "bill_type", "month", "amount", "due_date", "status"]
    list_filter = ["status", "bill_type", "month"]
    raw_id_fields = ["tenancy"]
    inlines = [PaymentInline]


@admin.register(RecurringCharge)
class RecurringChargeAdmin(admin.ModelAdmin):
    list_display = ["id", "tenancy", "bill_type", "amount"]
    raw_id_fields = ["tenancy"]


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ["id", "bill", "amount", "method", "status", "paid_at", "confirmed_at"]
    list_filter = ["status", "method"]
    raw_id_fields = ["bill"]
