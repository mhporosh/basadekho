import calendar
import datetime

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from community.models import Notification
from community.services import notify
from core.dates import first_of_month

from .models import Bill

K = Notification.Kind


def due_date_for(month: datetime.date) -> datetime.date:
    last = calendar.monthrange(month.year, month.month)[1]
    return month.replace(day=min(settings.BILL_DUE_DAY, last))


def covers_month(tenancy, month: datetime.date) -> bool:
    last_day = month.replace(day=calendar.monthrange(month.year, month.month)[1])
    if tenancy.start_date > last_day:
        return False
    if tenancy.end_date and tenancy.end_date < month:
        return False
    return True


@transaction.atomic
def generate_bills(tenancy, month: datetime.date | None = None, notify_tenant=True):
    """Make this month's bills from the tenancy's fixed monthly charges.

    Safe to run again: the (tenancy, bill_type, month) rule means a bill that
    already exists is left alone.
    """
    month = first_of_month(month or timezone.localdate())
    if not tenancy.is_active or not covers_month(tenancy, month):
        return []
    created = []
    for charge in tenancy.recurring_charges.all():
        bill, made = Bill.objects.get_or_create(
            tenancy=tenancy,
            bill_type=charge.bill_type,
            month=month,
            defaults={"amount": charge.amount, "due_date": due_date_for(month)},
        )
        if made:
            created.append(bill)
    if created and notify_tenant:
        notify(tenancy.tenant, K.BILL_CREATED, tenancy_id=tenancy.id, month=month.strftime("%Y-%m"),
               count=len(created), total=str(sum(b.amount for b in created)))
    return created
