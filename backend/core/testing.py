"""Small helpers shared by the test suites."""
import datetime
import shutil
import tempfile
from decimal import Decimal

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import User
from properties.models import Area, Building, Flat, Listing

_tmp_media = tempfile.mkdtemp(prefix="basadekho-test-")


@override_settings(MEDIA_ROOT=_tmp_media + "/public", PRIVATE_MEDIA_ROOT=_tmp_media + "/private")
class BaseAPITest(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(_tmp_media, ignore_errors=True)

    def setUp(self):
        self.landlord = User.objects.create_user("01711111111", "pass12345word", full_name="বাড়িওয়ালা", is_landlord=True, is_tenant=False)
        self.tenant = User.objects.create_user("01722222222", "pass12345word", full_name="ভাড়াটিয়া")
        self.other = User.objects.create_user("01733333333", "pass12345word", full_name="অন্য কেউ")
        div = Area.objects.create(level=Area.Level.DIVISION, name_bn="ঢাকা", name_en="Dhaka")
        dist = Area.objects.create(parent=div, level=Area.Level.DISTRICT, name_bn="ঢাকা", name_en="Dhaka")
        self.thana = Area.objects.create(parent=dist, level=Area.Level.THANA, name_bn="মিরপুর", name_en="Mirpur")
        self.area = Area.objects.create(parent=self.thana, level=Area.Level.AREA, name_bn="মিরপুর ১০", name_en="Mirpur 10")
        self.building = Building.objects.create(owner=self.landlord, area=self.area, name="ভিলা", address="রোড ১", total_floors=5, has_lift=True)
        self.flat = Flat.objects.create(building=self.building, flat_no="3A", floor=3, bedrooms=3, bathrooms=2)
        self.listing = Listing.objects.create(
            flat=self.flat, title="৩ বেডরুম", rent=Decimal("20000"), advance=Decimal("40000"),
            available_from=timezone.localdate() + datetime.timedelta(days=10), status=Listing.Status.ACTIVE,
        )

    def as_(self, user):
        self.client.force_authenticate(user)
        return self.client

    def accept_flow(self):
        """Tenant requests, landlord accepts; returns the tenancy id."""
        r = self.as_(self.tenant).post("/api/rent-requests/", {"listing": self.listing.id, "message": "আগ্রহী"})
        assert r.status_code == 201, r.data
        r = self.as_(self.landlord).post(f"/api/rent-requests/{r.data['id']}/accept/")
        assert r.status_code == 201, r.data
        return r.data["id"]
