from django.conf import settings
from django.utils import timezone

from community.models import Notification
from community.services import notify

from .models import Bill
from .services import generate_bills


def generate_monthly_bills():
    """Runs on the 1st of each month (see core/cron.py)."""
    from rentals.models import Tenancy

    total = 0
    for tenancy in Tenancy.objects.filter(is_active=True).select_related("tenant"):
        total += len(generate_bills(tenancy))
    return total


def send_bill_reminders():
    """Daily: remind tenants N days before the due date, on it, and weekly while overdue."""
    today = timezone.localdate()
    before = settings.BILL_REMINDER_DAYS_BEFORE
    sent = 0
    bills = Bill.objects.exclude(status=Bill.Status.PAID).filter(tenancy__is_active=True).select_related("tenancy__tenant")
    for bill in bills:
        days_left = (bill.due_date - today).days
        if days_left in (before, 0) or (days_left < 0 and -days_left % 7 == 0):
            notify(bill.tenancy.tenant, Notification.Kind.BILL_DUE, bill_id=bill.id, tenancy_id=bill.tenancy_id,
                   bill_type=bill.bill_type, amount=str(bill.amount), due_date=str(bill.due_date), days_left=days_left)
            sent += 1
    return sent
