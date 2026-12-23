from django.core.exceptions import ValidationError
from django.test import TestCase
from rest_framework.test import APITestCase

from core.phone import normalize_phone, validate_bd_phone

from .models import User


class PhoneTests(TestCase):
    def test_normalize(self):
        self.assertEqual(normalize_phone("+880 1712-345678"), "01712345678")
        self.assertEqual(normalize_phone("৮৮০১৭১২৩৪৫৬৭৮"), "01712345678")

    def test_invalid(self):
        with self.assertRaises(ValidationError):
            validate_bd_phone("01212345678")


class AuthTests(APITestCase):
    def test_register_login_me(self):
        r = self.client.post("/api/auth/register/", {
            "phone": "+8801812345678", "full_name": "রহিম", "password": "strong-pass-99", "is_landlord": True,
        })
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["user"]["phone"], "01812345678")
        r = self.client.post("/api/auth/login/", {"phone": "01812-345678", "password": "strong-pass-99"})
        self.assertEqual(r.status_code, 200, r.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.data["full_name"], "রহিম")
        self.assertTrue(me.data["is_landlord"])

    def test_login_throttled_per_phone_not_per_ip(self):
        from django.core.cache import cache

        cache.clear()
        User.objects.create_user("01812345678", "strong-pass-99", full_name="a")
        User.objects.create_user("01912345678", "strong-pass-99", full_name="b")
        codes = [self.client.post("/api/auth/login/", {"phone": "01812345678", "password": "wrong"}).status_code for _ in range(11)]
        self.assertEqual(codes[-1], 429)
        # Someone else behind the same IP can still log in.
        r = self.client.post("/api/auth/login/", {"phone": "01912345678", "password": "strong-pass-99"})
        self.assertEqual(r.status_code, 200)
        cache.clear()

    def test_duplicate_phone(self):
        User.objects.create_user("01812345678", "x" * 10, full_name="a")
        r = self.client.post("/api/auth/register/", {"phone": "01812345678", "full_name": "b", "password": "strong-pass-99"})
        self.assertEqual(r.status_code, 400)

    def test_needs_a_role(self):
        u = User.objects.create_user("01812345678", "strong-pass-99", full_name="a")
        self.client.force_authenticate(u)
        r = self.client.patch("/api/auth/me/", {"is_landlord": False, "is_tenant": False}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_otp(self):
        u = User.objects.create_user("01812345678", "strong-pass-99", full_name="a")
        self.client.force_authenticate(u)
        code = self.client.post("/api/auth/otp/request/").data["debug_code"]
        self.assertEqual(self.client.post("/api/auth/otp/verify/", {"code": "000000" if code != "000000" else "111111"}).status_code, 400)
        r = self.client.post("/api/auth/otp/verify/", {"code": code})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.data["phone_verified"])
