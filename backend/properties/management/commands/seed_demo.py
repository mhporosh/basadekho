"""Demo users, buildings, posts, a past tenancy with a review and a running tenancy with bills.

    python manage.py seed_demo

Logins (password for all: basadekho123)
    01700000001  বাড়িওয়ালা
    01700000002  ভাড়াটিয়া
    01700000003  ভাড়াটিয়া (চলমান ভাড়া, বিল আছে)
"""
import datetime
import io
from decimal import Decimal

from django.core.files.base import ContentFile
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw

from accounts.models import User
from billing.models import BillType, Payment, RecurringCharge
from billing.services import generate_bills
from community.models import Review
from properties.models import Area, Building, Flat, Listing, ListingImage
from rentals.models import LeaveReason, Tenancy

PASSWORD = "basadekho123"
PALETTE = ["#EAD9C2", "#E3C9A8", "#D9B994", "#F1E4D0"]


def picture(label, seed):
    """A simple cream-and-wood room sketch so the demo has photos."""
    img = Image.new("RGB", (960, 640), PALETTE[seed % len(PALETTE)])
    d = ImageDraw.Draw(img)
    d.rectangle([0, 470, 960, 640], fill="#C9A27E")
    for x in range(0, 960, 80):
        d.line([x, 470, x - 40, 640], fill="#B48A64", width=3)
    d.rectangle([120, 140, 360, 360], fill="#FBF5E9", outline="#48291D", width=8)
    d.line([240, 140, 240, 360], fill="#48291D", width=6)
    d.rectangle([600, 160, 760, 470], fill="#BA5C2B", outline="#48291D", width=8)
    d.ellipse([725, 310, 745, 330], fill="#FBF5E9")
    d.text((40, 40), label, fill="#48291D", font_size=48)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=82)
    return ContentFile(buf.getvalue(), name=f"{label.lower()}.jpg")


class Command(BaseCommand):
    help = "Demo তথ্য যোগ করে (শুধু development এর জন্য)"

    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="demo বাড়িওয়ালা আগে থেকে থাকলেও আবার চালাবে")

    @transaction.atomic
    def handle(self, *args, **opts):
        if User.objects.filter(phone="01700000001").exists() and not opts["force"]:
            raise CommandError("Demo তথ্য আগেই আছে।")
        if not Area.objects.exists():
            call_command("seed_areas")

        def user(phone, name, landlord=False, tenant=True):
            u, made = User.objects.get_or_create(
                phone=phone, defaults={"full_name": name, "is_landlord": landlord, "is_tenant": tenant,
                                       "phone_verified_at": timezone.now()}
            )
            if made:
                u.set_password(PASSWORD)
                u.save()
            return u

        landlord = user("01700000001", "আব্দুল করিম", landlord=True, tenant=False)
        tenant = user("01700000002", "রাকিব হাসান")
        tenant2 = user("01700000003", "নুসরাত জাহান")
        old_tenant = user("01700000004", "সাবরিনা আক্তার")
        # Staff account for /admin only (the demo landlord and tenants are ordinary users).
        admin = user("01700000000", "অ্যাডমিন", tenant=False)
        admin.is_staff = admin.is_superuser = True
        admin.save(update_fields=["is_staff", "is_superuser"])

        mirpur10 = Area.objects.get(name_en="Mirpur 10")
        dhanmondi = Area.objects.get(name_en="Dhanmondi 27")

        b1 = Building.objects.create(owner=landlord, area=mirpur10, name="করিম ভিলা", address="বাড়ি ১২, রোড ৫, মিরপুর ১০",
                                     total_floors=6, has_lift=True, has_guard=True, has_generator=True)
        b2 = Building.objects.create(owner=landlord, area=dhanmondi, name="শান্তি নীড়", address="বাড়ি ৩৪, রোড ২৭ (পুরাতন), ধানমন্ডি",
                                     total_floors=5, has_guard=True, has_parking=True)

        f1 = Flat.objects.create(building=b1, flat_no="4A", floor=4, size_sqft=1150, bedrooms=3, bathrooms=2,
                                 balconies=2, has_drawing=True, has_dining=True)
        f2 = Flat.objects.create(building=b1, flat_no="2B", floor=2, size_sqft=750, bedrooms=2, bathrooms=1,
                                 balconies=1, has_dining=True, gas_type=Flat.GasType.CYLINDER)
        f3 = Flat.objects.create(building=b2, flat_no="3", floor=3, size_sqft=1400, bedrooms=3, bathrooms=3,
                                 balconies=2, has_drawing=True, has_dining=True)
        f4 = Flat.objects.create(building=b2, flat_no="1", floor=1, size_sqft=900, bedrooms=2, bathrooms=2,
                                 balconies=1, has_dining=True)

        today = timezone.localdate()

        # A finished tenancy on f1, with the review a new tenant will read.
        old = Tenancy.objects.create(flat=f1, tenant=old_tenant, monthly_rent=Decimal("20000"),
                                     start_date=datetime.date(today.year - 2, 1, 1),
                                     end_date=today - datetime.timedelta(days=20), status=Tenancy.Status.ENDED,
                                     leave_reason=LeaveReason.RELOCATION)
        Review.objects.create(tenancy=old, author=old_tenant, target=Review.Target.PROPERTY, rating=4,
                              comment="বাড়িওয়ালা ভালো মানুষ, পানি ও গ্যাসের সমস্যা ছিল না। অফিস বদলানোয় বাসা ছেড়েছি।",
                              reply="ধন্যবাদ, আপনাদের জন্য শুভকামনা।")
        Review.objects.create(tenancy=old, author=landlord, target=Review.Target.TENANT, rating=5,
                              comment="সময়মতো ভাড়া দিয়েছেন, বাসা পরিষ্কার রেখেছেন।")

        posts = [
            (f1, "মিরপুর ১০ এ ৩ বেডরুমের ফ্ল্যাট, লিফট ও জেনারেটর সহ", Decimal("22000"), Decimal("44000"),
             Listing.TenantType.FAMILY, ["Bedroom", "Drawing", "Kitchen", "Bathroom"]),
            (f2, "ছোট পরিবারের জন্য ২ বেডরুম, মিরপুর ১০", Decimal("13000"), Decimal("26000"),
             Listing.TenantType.ANY, ["Bedroom", "Kitchen"]),
            (f3, "ধানমন্ডিতে খোলামেলা ৩ বেডরুম, পার্কিং আছে", Decimal("38000"), Decimal("76000"),
             Listing.TenantType.FAMILY, ["Drawing", "Bedroom", "Balcony"]),
        ]
        for i, (flat, title, rent, adv, ttype, captions) in enumerate(posts):
            listing = Listing.objects.create(
                flat=flat, title=title, rent=rent, advance=adv, tenant_type=ttype, status=Listing.Status.ACTIVE,
                available_from=today.replace(day=1) + datetime.timedelta(days=32),
                description="মেইন রোড থেকে ২ মিনিট হাঁটা পথ। কাছেই বাজার, স্কুল ও মসজিদ। "
                            "গ্যাস, পানি ও বিদ্যুতের সংযোগ নিয়মিত।",
            )
            for j, cap in enumerate(captions):
                ListingImage.objects.create(listing=listing, image=picture(cap, i + j), caption=cap, sort_order=j)

        # A running tenancy on f4 with this month's bills.
        running = Tenancy.objects.create(flat=f4, tenant=tenant2, monthly_rent=Decimal("18000"),
                                         advance_paid=Decimal("36000"),
                                         start_date=(today.replace(day=1) - datetime.timedelta(days=60)).replace(day=1),
                                         status=Tenancy.Status.ONGOING)
        for bt, amt in [(BillType.RENT, "18000"), (BillType.GAS, "1080"), (BillType.WATER, "600"),
                        (BillType.GUARD, "500")]:
            RecurringCharge.objects.create(tenancy=running, bill_type=bt, amount=Decimal(amt))
        bills = generate_bills(running, today, notify_tenant=False)
        rent_bill = next(b for b in bills if b.bill_type == BillType.RENT)
        Payment.objects.create(bill=rent_bill, amount=Decimal("18000"), method=Payment.Method.BKASH,
                               transaction_id="9XK2L0P1QZ", paid_at=timezone.now())

        self.stdout.write(self.style.SUCCESS(
            "Demo তৈরি হয়েছে। Login (পাসওয়ার্ড basadekho123): "
            "01700000001 বাড়িওয়ালা, 01700000002 ভাড়াটিয়া, 01700000003 চলমান ভাড়াটিয়া, "
            "01700000000 admin (/admin)"
        ))
