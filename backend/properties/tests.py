import io

from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from core.testing import BaseAPITest

from .models import Listing


def png():
    buf = io.BytesIO()
    Image.new("RGB", (10, 10), "#BA5C2B").save(buf, "PNG")
    return SimpleUploadedFile("room.png", buf.getvalue(), content_type="image/png")


class ListingTests(BaseAPITest):
    def test_search_is_public_but_landlord_details_need_login(self):
        r = self.client.get("/api/listings/", {"area": self.thana.id})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["count"], 1)
        detail = self.client.get(f"/api/listings/{self.listing.id}/").data
        self.assertEqual(detail["title"], self.listing.title)
        self.assertIsNone(detail["landlord"])
        self.assertNotIn(self.landlord.phone, str(detail))
        self.assertIsNone(detail["my_request"])
        self.assertFalse(detail["is_saved"])
        # Logged in, the landlord's details appear.
        detail = self.as_(self.tenant).get(f"/api/listings/{self.listing.id}/").data
        self.assertEqual(detail["landlord"]["phone"], self.landlord.phone)

    def test_anonymous_cannot_act(self):
        self.assertEqual(self.client.get("/api/listings/saved/").status_code, 401)
        self.assertEqual(self.client.post(f"/api/listings/{self.listing.id}/save/").status_code, 401)
        self.assertEqual(self.client.get("/api/listings/", {"mine": 1}).status_code, 401)
        self.assertEqual(self.client.post("/api/conversations/", {"listing": self.listing.id}).status_code, 401)
        self.assertEqual(self.client.post("/api/rent-requests/", {"listing": self.listing.id}).status_code, 401)

    def test_anonymous_sees_only_live_posts(self):
        self.listing.status = Listing.Status.DRAFT
        self.listing.save()
        self.assertEqual(self.client.get("/api/listings/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/listings/{self.listing.id}/").status_code, 404)

    def test_search_filters(self):
        c = self.as_(self.tenant)
        r = c.get("/api/listings/", {"area": self.thana.id, "max_rent": 25000, "has_lift": True})
        self.assertEqual(r.data["count"], 1)
        r = c.get("/api/listings/", {"min_rent": 30000})
        self.assertEqual(r.data["count"], 0)
        r = c.get("/api/listings/", {"q": "মিরপুর"})
        self.assertEqual(r.data["count"], 1)

    def test_drafts_hidden_from_others(self):
        self.listing.status = Listing.Status.DRAFT
        self.listing.save()
        self.assertEqual(self.as_(self.tenant).get(f"/api/listings/{self.listing.id}/").status_code, 404)
        self.assertEqual(self.as_(self.landlord).get(f"/api/listings/{self.listing.id}/").status_code, 200)

    def test_landlord_creates_listing_with_images(self):
        self.listing.delete()
        c = self.as_(self.landlord)
        r = c.post("/api/listings/", {"flat": self.flat.id, "title": "নতুন", "rent": "15000",
                                      "available_from": "2030-01-01", "status": "active"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        lid = r.data["id"]
        r = c.post(f"/api/listings/{lid}/images/", {"image": [png(), png()], "caption": ["বেডরুম", "রান্নাঘর"]}, format="multipart")
        self.assertEqual(r.status_code, 201, r.data)
        detail = c.get(f"/api/listings/{lid}/").data
        self.assertEqual([i["caption"] for i in detail["images"]], ["বেডরুম", "রান্নাঘর"])

    def test_one_open_listing_per_flat(self):
        r = self.as_(self.landlord).post("/api/listings/", {"flat": self.flat.id, "title": "আবার", "rent": "1",
                                                            "available_from": "2030-01-01"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_cannot_post_for_someone_elses_flat(self):
        self.other.is_landlord = True
        self.other.save()
        r = self.as_(self.other).post("/api/listings/", {"flat": self.flat.id, "title": "x", "rent": "1",
                                                         "available_from": "2030-01-01"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_tenant_only_cannot_create_building(self):
        r = self.as_(self.tenant).post("/api/buildings/", {"area": self.area.id, "name": "x", "address": "y"})
        self.assertEqual(r.status_code, 403)

    def test_save(self):
        c = self.as_(self.tenant)
        c.post(f"/api/listings/{self.listing.id}/save/")
        self.assertEqual(c.get("/api/listings/saved/").data["count"], 1)
        self.assertTrue(c.get(f"/api/listings/{self.listing.id}/").data["is_saved"])
        c.delete(f"/api/listings/{self.listing.id}/save/")
        self.assertEqual(c.get("/api/listings/saved/").data["count"], 0)
