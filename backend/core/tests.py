"""Hosting pieces: cron URL, health check, first admin, Cloudinary storage, socket origins."""
import io
import json
import os
from unittest import mock

from django.core.files.base import ContentFile
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase, override_settings

from accounts.models import User
from core.storage import CloudinaryStorage


class CronTests(TestCase):
    def test_health_needs_nothing(self):
        self.assertEqual(self.client.get("/api/health/").json(), {"ok": True})

    @override_settings(CRON_SECRET="")
    def test_refused_without_a_configured_secret(self):
        r = self.client.post("/api/cron/bill-reminders/", HTTP_X_CRON_SECRET="")
        self.assertEqual(r.status_code, 403)

    @override_settings(CRON_SECRET="s3cret")
    def test_wrong_secret_and_get_are_refused(self):
        self.assertEqual(self.client.post("/api/cron/bill-reminders/", HTTP_X_CRON_SECRET="nope").status_code, 403)
        self.assertEqual(self.client.get("/api/cron/bill-reminders/", HTTP_X_CRON_SECRET="s3cret").status_code, 405)

    @override_settings(CRON_SECRET="s3cret")
    def test_runs_jobs_with_the_secret(self):
        r = self.client.post("/api/cron/monthly-bills/", HTTP_X_CRON_SECRET="s3cret")
        self.assertEqual(r.json(), {"job": "monthly-bills", "result": 0})
        self.assertEqual(self.client.post("/api/cron/nothing/", HTTP_X_CRON_SECRET="s3cret").status_code, 404)


class EnsureAdminTests(TestCase):
    def test_creates_once_and_never_resets_the_password(self):
        out = io.StringIO()
        with mock.patch.dict(os.environ, {"ADMIN_PHONE": "01799999999", "ADMIN_PASSWORD": "first-pass-123"}):
            call_command("ensure_admin", stdout=out)
        admin = User.objects.get(phone="01799999999")
        self.assertTrue(admin.is_staff and admin.is_superuser)
        with mock.patch.dict(os.environ, {"ADMIN_PHONE": "01799999999", "ADMIN_PASSWORD": "other-pass-456"}):
            call_command("ensure_admin", stdout=out)
        admin.refresh_from_db()
        self.assertTrue(admin.check_password("first-pass-123"))

    def test_skips_without_variables(self):
        with mock.patch.dict(os.environ, {"ADMIN_PHONE": "", "ADMIN_PASSWORD": ""}):
            call_command("ensure_admin", stdout=io.StringIO())
        self.assertFalse(User.objects.filter(is_superuser=True).exists())


class CloudinaryStorageTests(SimpleTestCase):
    def setUp(self):
        import cloudinary

        env = mock.patch.dict(os.environ, {"CLOUDINARY_URL": "cloudinary://key:secret@demo-cloud"})
        env.start()
        self.addCleanup(env.stop)
        cloudinary.reset_config()
        self.addCleanup(cloudinary.reset_config)

    def test_public_photo_upload_and_url(self):
        s = CloudinaryStorage()
        with mock.patch("cloudinary.uploader.upload") as up:
            name = s.save("listings/ab12.jpg", ContentFile(b"img", name="x.jpg"))
        self.assertEqual(name, "listings/ab12.jpg")
        kw = up.call_args.kwargs
        self.assertEqual((kw["public_id"], kw["resource_type"], kw["type"]), ("listings/ab12", "image", "upload"))
        url = s.url(name)
        self.assertTrue(url.startswith("https://res.cloudinary.com/demo-cloud/image/upload/"))
        self.assertIn("f_auto,q_auto", url)
        self.assertTrue(url.endswith("/listings/ab12.jpg"))

    def test_private_paper_is_authenticated_raw_with_no_public_url(self):
        s = CloudinaryStorage(private=True)
        with mock.patch("cloudinary.uploader.upload") as up:
            s.save("tenant_documents/cd34.pdf", ContentFile(b"%PDF", name="x.pdf"))
        kw = up.call_args.kwargs
        self.assertEqual((kw["public_id"], kw["resource_type"], kw["type"]), ("tenant_documents/cd34.pdf", "raw", "authenticated"))
        with self.assertRaises(ValueError):
            s.url("tenant_documents/cd34.pdf")
        signed = s._cdn_url("tenant_documents/cd34.pdf")
        self.assertRegex(signed, r"^https://res\.cloudinary\.com/demo-cloud/raw/authenticated/s--[\w-]{8}--/")

    def test_private_paper_is_read_through_the_signed_url(self):
        s = CloudinaryStorage(private=True)
        fake = mock.MagicMock()
        fake.__enter__.return_value.read.return_value = b"%PDF-1.7"
        with mock.patch("core.storage.urlopen", return_value=fake) as op:
            f = s.open("tenant_documents/cd34.pdf")
        self.assertEqual(f.read(), b"%PDF-1.7")
        self.assertIn("/raw/authenticated/s--", op.call_args.args[0])

    def test_delete(self):
        s = CloudinaryStorage(private=True)
        with mock.patch("cloudinary.uploader.destroy") as d:
            s.delete("tenant_documents/cd34.pdf")
        d.assert_called_once_with("tenant_documents/cd34.pdf", resource_type="raw", type="authenticated", invalidate=True)


class AdminWakingTests(TestCase):
    def test_service_worker_carries_the_waiting_page(self):
        r = self.client.get("/admin-sw.js")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r["Content-Type"].startswith("text/javascript"))
        self.assertIn("no-cache", r["Cache-Control"])
        first = next(x for x in r.content.decode().splitlines() if x.startswith("const WAITING = "))
        page = json.loads(first.removeprefix("const WAITING = ").removesuffix(";"))
        self.assertIn("<svg", page)
        self.assertIn("/api/health/", page)

    def test_admin_answers_are_marked_and_register_the_worker(self):
        r = self.client.get("/admin/login/")
        self.assertContains(r, "/admin-sw.js")
        self.assertEqual(r["X-BasaDekho"], "admin")
        self.assertEqual(self.client.get("/admin/no-such-page/")["X-BasaDekho"], "admin")
        self.assertNotIn("X-BasaDekho", self.client.get("/api/health/"))


class SocketOriginTests(SimpleTestCase):
    def test_site_origin_is_allowed_and_strangers_are_not(self):
        from channels.security.websocket import OriginValidator
        from urllib.parse import urlparse

        v = OriginValidator(None, ["basadekho-api.onrender.com", "https://basadekho.vercel.app"])
        self.assertTrue(v.valid_origin(urlparse("https://basadekho.vercel.app")))
        self.assertTrue(v.valid_origin(urlparse("https://basadekho-api.onrender.com")))
        self.assertFalse(v.valid_origin(urlparse("https://evil.example")))
