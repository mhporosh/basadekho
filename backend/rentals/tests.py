import datetime

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.utils import timezone

from community.models import Notification
from core.testing import BaseAPITest
from properties.models import Listing

from .models import RentRequest, Tenancy, TenantDocument, TenantForm


class RequestFlowTests(BaseAPITest):
    def test_accept_creates_tenancy_and_marks_rented(self):
        rival = self.other
        self.as_(rival).post("/api/rent-requests/", {"listing": self.listing.id})
        tid = self.accept_flow()
        t = Tenancy.objects.get(pk=tid)
        self.assertEqual(t.tenant, self.tenant)
        self.assertEqual(t.status, Tenancy.Status.DOCS_PENDING)
        self.assertTrue(t.is_active)
        self.assertEqual(t.recurring_charges.get().amount, self.listing.rent)
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.status, Listing.Status.RENTED)
        # The other pending request is closed and told.
        self.assertEqual(RentRequest.objects.get(tenant=rival).status, RentRequest.Status.REJECTED)
        self.assertTrue(Notification.objects.filter(user=rival, kind="request_rejected").exists())
        self.assertTrue(Notification.objects.filter(user=self.tenant, kind="request_accepted").exists())

    def test_only_landlord_accepts(self):
        r = self.as_(self.tenant).post("/api/rent-requests/", {"listing": self.listing.id})
        self.assertEqual(self.as_(self.tenant).post(f"/api/rent-requests/{r.data['id']}/accept/").status_code, 403)

    def test_no_duplicate_pending_and_withdraw(self):
        c = self.as_(self.tenant)
        r = c.post("/api/rent-requests/", {"listing": self.listing.id})
        self.assertEqual(c.post("/api/rent-requests/", {"listing": self.listing.id}).status_code, 400)
        self.assertEqual(c.post(f"/api/rent-requests/{r.data['id']}/withdraw/").data["status"], "withdrawn")
        self.assertEqual(c.post("/api/rent-requests/", {"listing": self.listing.id}).status_code, 201)

    def test_landlord_cannot_request_own_listing(self):
        self.landlord.is_tenant = True
        self.landlord.save()
        self.assertEqual(self.as_(self.landlord).post("/api/rent-requests/", {"listing": self.listing.id}).status_code, 400)

    def test_db_allows_one_running_tenancy_per_flat(self):
        Tenancy.objects.create(flat=self.flat, tenant=self.tenant, monthly_rent=1, start_date=timezone.localdate())
        with self.assertRaises(IntegrityError), transaction.atomic():
            Tenancy.objects.create(flat=self.flat, tenant=self.other, monthly_rent=1, start_date=timezone.localdate())

    def test_ended_tenancies_do_not_block(self):
        t = Tenancy.objects.create(flat=self.flat, tenant=self.tenant, monthly_rent=1, start_date=timezone.localdate())
        t.status = Tenancy.Status.ENDED
        t.save()
        self.assertIsNone(t.is_active)
        Tenancy.objects.create(flat=self.flat, tenant=self.other, monthly_rent=1, start_date=timezone.localdate(),
                               status=Tenancy.Status.ENDED)
        Tenancy.objects.create(flat=self.flat, tenant=self.other, monthly_rent=1, start_date=timezone.localdate())


class PaperworkTests(BaseAPITest):
    def setUp(self):
        super().setUp()
        self.tid = self.accept_flow()

    def form_payload(self, **kw):
        return {"father_name": "পিতা", "permanent_address": "গ্রাম", "nid": "1234567890",
                "members": [{"kind": "family", "name": "স্ত্রী", "age": 28, "relation": "স্ত্রী"}], **kw}

    def test_form_nid_is_encrypted_and_visible_to_parties_only(self):
        r = self.as_(self.tenant).put(f"/api/tenancies/{self.tid}/form/", self.form_payload(), format="json")
        self.assertEqual(r.status_code, 200, r.data)
        form = TenantForm.objects.get(tenancy_id=self.tid)
        self.assertNotIn("1234567890", form.nid_encrypted)
        self.assertEqual(form.nid, "1234567890")
        self.assertEqual(form.members.count(), 1)
        self.assertEqual(self.as_(self.landlord).get(f"/api/tenancies/{self.tid}/form/").data["nid"], "1234567890")
        self.assertEqual(self.as_(self.other).get(f"/api/tenancies/{self.tid}/form/").status_code, 404)

    def test_approval_starts_tenancy(self):
        self.as_(self.tenant).put(f"/api/tenancies/{self.tid}/form/", self.form_payload(), format="json")
        doc = self.as_(self.tenant).post(
            f"/api/tenancies/{self.tid}/documents/",
            {"kind": "nid_front", "file": SimpleUploadedFile("nid.png", b"\x89PNG data", content_type="image/png")},
            format="multipart",
        )
        self.assertEqual(doc.status_code, 201, doc.data)
        landlord = self.as_(self.landlord)
        self.assertEqual(landlord.post(f"/api/tenancies/{self.tid}/form/approve/").status_code, 200)
        self.assertEqual(Tenancy.objects.get(pk=self.tid).status, Tenancy.Status.DOCS_PENDING)
        landlord.post(f"/api/tenant-documents/{doc.data['id']}/approve/")
        self.assertEqual(Tenancy.objects.get(pk=self.tid).status, Tenancy.Status.ONGOING)
        # Approved form is locked.
        r = self.as_(self.tenant).put(f"/api/tenancies/{self.tid}/form/", self.form_payload(), format="json")
        self.assertEqual(r.status_code, 400)

    def test_private_file_access(self):
        doc = self.as_(self.tenant).post(
            f"/api/tenancies/{self.tid}/documents/",
            {"kind": "nid_front", "file": SimpleUploadedFile("nid.pdf", b"%PDF-1.4", content_type="application/pdf")},
            format="multipart",
        ).data
        self.assertNotIn("file", doc)  # no URL is ever handed out
        self.assertEqual(self.as_(self.landlord).get(f"/api/tenant-documents/{doc['id']}/file/").status_code, 200)
        self.assertEqual(self.as_(self.other).get(f"/api/tenant-documents/{doc['id']}/file/").status_code, 404)

    def test_hard_copy_or_file(self):
        c = self.as_(self.tenant)
        self.assertEqual(c.post(f"/api/tenancies/{self.tid}/documents/", {"kind": "photo"}).status_code, 400)
        r = c.post(f"/api/tenancies/{self.tid}/documents/", {"kind": "photo", "is_hard_copy": True})
        self.assertEqual(r.status_code, 201)
        with self.assertRaises(IntegrityError), transaction.atomic():
            TenantDocument.objects.create(tenancy_id=self.tid, kind="agreement", is_hard_copy=False)

    def test_notice_and_end(self):
        end = timezone.localdate() + datetime.timedelta(days=30)
        r = self.as_(self.tenant).post(f"/api/tenancies/{self.tid}/notice/", {"end_date": end, "leave_reason": "security"})
        self.assertEqual(r.data["status"], "notice_given")
        self.assertEqual(r.data["leave_reason"], "security")
        r = self.as_(self.landlord).post(f"/api/tenancies/{self.tid}/end/", {})
        self.assertEqual(r.data["status"], "ended")
        self.assertIsNone(r.data["is_active"])
        self.assertEqual(self.as_(self.other).get(f"/api/tenancies/{self.tid}/").status_code, 404)
