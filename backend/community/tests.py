import datetime

from django.db import IntegrityError, transaction
from django.utils import timezone

from core.testing import BaseAPITest
from rentals.models import Tenancy

from .models import Notification, Review


class ReviewTests(BaseAPITest):
    def setUp(self):
        super().setUp()
        self.tid = self.accept_flow()
        Tenancy.objects.filter(pk=self.tid).update(start_date=timezone.localdate() - datetime.timedelta(days=400))

    def end(self):
        self.as_(self.tenant).post(f"/api/tenancies/{self.tid}/end/", {"leave_reason": "rent_increase"})

    def test_review_only_after_leaving(self):
        r = self.as_(self.tenant).post("/api/reviews/", {"tenancy": self.tid, "rating": 4, "comment": "ভালো"})
        self.assertEqual(r.status_code, 400)
        self.end()
        r = self.as_(self.tenant).post("/api/reviews/", {"tenancy": self.tid, "rating": 4, "comment": "ভালো"})
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["target"], "property")
        self.assertEqual(self.as_(self.tenant).post("/api/reviews/", {"tenancy": self.tid, "rating": 5}).status_code, 400)

    def test_outsider_cannot_review(self):
        self.end()
        r = self.as_(self.other).post("/api/reviews/", {"tenancy": self.tid, "rating": 1})
        self.assertEqual(r.status_code, 400)

    def test_rating_range_in_db(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Review.objects.create(tenancy_id=self.tid, author=self.tenant, target="property", rating=6)

    def test_review_shows_on_listing_with_reason_and_reply(self):
        self.end()
        rid = self.as_(self.tenant).post("/api/reviews/", {"tenancy": self.tid, "rating": 3, "comment": "ঠিক আছে"}).data["id"]
        self.assertEqual(self.as_(self.other).post(f"/api/reviews/{rid}/reply/", {"reply": "x"}).status_code, 403)
        self.as_(self.landlord).post(f"/api/reviews/{rid}/reply/", {"reply": "ধন্যবাদ"})
        detail = self.as_(self.other).get(f"/api/listings/{self.listing.id}/").data
        self.assertEqual(detail["avg_rating"], 3.0)
        self.assertEqual(detail["reviews"][0]["leave_reason"], "rent_increase")
        self.assertEqual(detail["reviews"][0]["reply"], "ধন্যবাদ")

    def test_hidden_reviews_disappear(self):
        self.end()
        self.as_(self.tenant).post("/api/reviews/", {"tenancy": self.tid, "rating": 1, "comment": "মিথ্যা"})
        Review.objects.update(is_hidden=True)
        self.assertEqual(self.as_(self.other).get(f"/api/listings/{self.listing.id}/").data["reviews"], [])

    def test_tenant_review_visible_only_to_asked_landlord(self):
        self.end()
        self.as_(self.landlord).post("/api/reviews/", {"tenancy": self.tid, "rating": 5, "comment": "ভালো ভাড়াটিয়া"})
        self.assertEqual(self.as_(self.other).get("/api/reviews/", {"target": "tenant"}).data["count"], 0)
        # Another landlord who gets a request from this tenant can see it.
        from properties.models import Building, Flat, Listing

        self.other.is_landlord = True
        self.other.save()
        b = Building.objects.create(owner=self.other, area=self.area, name="b", address="a")
        lst = Listing.objects.create(flat=Flat.objects.create(building=b, flat_no="1"), title="t", rent=1,
                                     available_from=timezone.localdate(), status="active")
        req = self.as_(self.tenant).post("/api/rent-requests/", {"listing": lst.id}).data
        r = self.as_(self.other).get(f"/api/rent-requests/{req['id']}/tenant-reviews/")
        self.assertEqual(len(r.data), 1)
        self.assertEqual(self.as_(self.other).get("/api/reviews/", {"target": "tenant"}).data["count"], 1)


class NotificationReportTests(BaseAPITest):
    def test_notifications(self):
        self.as_(self.tenant).post("/api/rent-requests/", {"listing": self.listing.id})
        c = self.as_(self.landlord)
        self.assertEqual(c.get("/api/notifications/unread-count/").data["count"], 1)
        n = c.get("/api/notifications/").data["results"][0]
        self.assertEqual(n["kind"], Notification.Kind.REQUEST_RECEIVED)
        c.post("/api/notifications/read-all/")
        self.assertEqual(c.get("/api/notifications/unread-count/").data["count"], 0)

    def test_report(self):
        c = self.as_(self.tenant)
        self.assertEqual(c.post("/api/reports/", {"reason": "x"}).status_code, 400)
        self.assertEqual(c.post("/api/reports/", {"listing": self.listing.id, "reason": "ভুয়া পোস্ট"}).status_code, 201)
