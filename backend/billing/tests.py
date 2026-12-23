import datetime
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.test import override_settings
from django.utils import timezone

from community.models import Notification
from core.testing import BaseAPITest
from rentals.models import Tenancy

from .models import Bill, RecurringCharge
from .tasks import generate_monthly_bills, send_bill_reminders


class BillingTests(BaseAPITest):
    def setUp(self):
        super().setUp()
        self.tid = self.accept_flow()
        Tenancy.objects.filter(pk=self.tid).update(start_date=timezone.localdate().replace(day=1))
        RecurringCharge.objects.create(tenancy_id=self.tid, bill_type="gas", amount=Decimal("1080"))

    def test_monthly_generation_is_idempotent(self):
        self.assertEqual(generate_monthly_bills(), 2)
        self.assertEqual(generate_monthly_bills(), 0)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Bill.objects.create(tenancy_id=self.tid, bill_type="gas", month=timezone.localdate(), amount=1,
                                due_date=timezone.localdate())

    def test_payment_counts_only_after_confirmation(self):
        generate_monthly_bills()
        rent = Bill.objects.get(tenancy_id=self.tid, bill_type="rent")
        r = self.as_(self.tenant).post(f"/api/bills/{rent.id}/pay/", {"amount": "5000", "method": "bkash"})
        self.assertEqual(r.status_code, 400)  # bKash needs a transaction id
        r = self.as_(self.tenant).post(f"/api/bills/{rent.id}/pay/", {"amount": "5000", "method": "bkash", "transaction_id": "TX1"})
        self.assertEqual(r.status_code, 201, r.data)
        rent.refresh_from_db()
        self.assertEqual(rent.status, Bill.Status.UNPAID)
        # Tenant cannot confirm their own payment.
        self.assertEqual(self.as_(self.tenant).post(f"/api/payments/{r.data['id']}/confirm/").status_code, 403)
        self.as_(self.landlord).post(f"/api/payments/{r.data['id']}/confirm/")
        rent.refresh_from_db()
        self.assertEqual(rent.status, Bill.Status.PARTIAL)
        r = self.as_(self.tenant).post(f"/api/bills/{rent.id}/pay/", {"amount": "15000", "method": "cash"})
        self.as_(self.landlord).post(f"/api/payments/{r.data['id']}/confirm/")
        rent.refresh_from_db()
        self.assertEqual(rent.status, Bill.Status.PAID)

    def test_overpay_rejected(self):
        generate_monthly_bills()
        gas = Bill.objects.get(tenancy_id=self.tid, bill_type="gas")
        r = self.as_(self.tenant).post(f"/api/bills/{gas.id}/pay/", {"amount": "5000", "method": "cash"})
        self.assertEqual(r.status_code, 400)

    def test_summary(self):
        generate_monthly_bills()
        r = self.as_(self.landlord).get("/api/bills/summary/")
        self.assertEqual(r.data["totals"]["billed"], "21080.00")
        self.assertEqual(r.data["rows"][0]["tenant_name"], self.tenant.full_name)

    def test_landlord_adds_one_off_bill(self):
        r = self.as_(self.landlord).post("/api/bills/", {"tenancy": self.tid, "bill_type": "electricity",
                                                         "month": timezone.localdate().isoformat(), "amount": "950"})
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["month"], timezone.localdate().replace(day=1).isoformat())
        self.assertEqual(self.as_(self.tenant).post("/api/bills/", {"tenancy": self.tid, "bill_type": "waste",
                                                                    "month": "2030-01-01", "amount": "1"}).status_code, 403)

    @override_settings(BILL_REMINDER_DAYS_BEFORE=3)
    def test_reminders(self):
        generate_monthly_bills()
        Bill.objects.filter(tenancy_id=self.tid).update(due_date=timezone.localdate() + datetime.timedelta(days=3))
        self.assertEqual(send_bill_reminders(), 2)
        self.assertEqual(Notification.objects.filter(user=self.tenant, kind="bill_due").count(), 2)
