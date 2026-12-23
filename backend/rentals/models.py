from django.conf import settings
from django.db import models
from django.db.models import Q

from core import crypto
from core.models import TimeStampedModel
from core.storage import private_storage
from core.uploads import tenant_document


class ReviewStatus(models.TextChoices):
    """যাচাইয়ের অবস্থা: থানার ফরম ও কাগজপত্র দুটোতেই ব্যবহার হয়।"""

    PENDING = "pending", "যাচাই বাকি"
    APPROVED = "approved", "অনুমোদিত ✓"
    RESUBMIT = "resubmit", "আবার দিতে হবে"


class LeaveReason(models.TextChoices):
    RENT_INCREASE = "rent_increase", "ভাড়া বৃদ্ধি"
    UTILITY = "utility", "পানি/গ্যাস/বিদ্যুতের সমস্যা"
    BEHAVIOUR = "behaviour", "আচরণগত সমস্যা"
    SECURITY = "security", "নিরাপত্তা"
    RELOCATION = "relocation", "চাকরি/পড়াশোনার জন্য বদলি"
    OTHER = "other", "অন্যান্য"


class RentRequest(TimeStampedModel):
    """বাসা ভাড়া নেওয়ার অনুরোধ।"""

    class Status(models.TextChoices):
        PENDING = "pending", "অপেক্ষমাণ"
        ACCEPTED = "accepted", "গৃহীত"
        REJECTED = "rejected", "বাতিল"
        WITHDRAWN = "withdrawn", "ভাড়াটিয়া তুলে নিয়েছে"

    listing = models.ForeignKey("properties.Listing", on_delete=models.PROTECT, related_name="requests", verbose_name="টু-লেট পোস্ট")
    tenant = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rent_requests", verbose_name="ভাড়াটিয়া")
    message = models.CharField(max_length=1000, blank=True, verbose_name="বার্তা")
    move_in_date = models.DateField(null=True, blank=True, verbose_name="ওঠার তারিখ")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, verbose_name="অবস্থা")
    decided_at = models.DateTimeField(null=True, blank=True, verbose_name="সিদ্ধান্তের সময়")

    def __str__(self):
        return f"{self.tenant} → {self.listing}"

    class Meta:
        verbose_name = "ভাড়ার অনুরোধ"
        verbose_name_plural = "ভাড়ার অনুরোধ"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["listing", "status"])]


class Tenancy(TimeStampedModel):
    """কে, কোন ফ্ল্যাটে, কবে থেকে কবে পর্যন্ত। পুরো system এর মূল table।"""

    class Status(models.TextChoices):
        DOCS_PENDING = "docs_pending", "কাগজপত্র বাকি"
        ONGOING = "ongoing", "চলমান"
        NOTICE_GIVEN = "notice_given", "নোটিশ দেওয়া হয়েছে"
        ENDED = "ended", "শেষ"

    flat = models.ForeignKey("properties.Flat", on_delete=models.PROTECT, related_name="tenancies", verbose_name="ফ্ল্যাট")
    tenant = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="tenancies", verbose_name="ভাড়াটিয়া")
    request = models.OneToOneField(
        RentRequest, null=True, blank=True, on_delete=models.SET_NULL, related_name="tenancy", verbose_name="ভাড়ার অনুরোধ"
    )
    monthly_rent = models.DecimalField(max_digits=10, decimal_places=2, help_text="চুক্তির সময়ের ভাড়া", verbose_name="মাসিক ভাড়া")
    advance_paid = models.DecimalField(max_digits=10, decimal_places=2, default=0, verbose_name="অগ্রিম দেওয়া হয়েছে")
    start_date = models.DateField(verbose_name="শুরুর তারিখ")
    end_date = models.DateField(null=True, blank=True, verbose_name="শেষের তারিখ")
    status = models.CharField(max_length=15, choices=Status.choices, default=Status.DOCS_PENDING, verbose_name="অবস্থা")
    leave_reason = models.CharField(max_length=20, choices=LeaveReason.choices, blank=True, verbose_name="ছেড়ে যাওয়ার কারণ")
    # True while the tenancy runs, NULL once it ends. A unique (flat, is_active)
    # index then allows only one running tenancy per flat: MySQL lets any number
    # of NULLs through a unique index but has no partial indexes.
    is_active = models.BooleanField(null=True, default=True, verbose_name="চলমান")

    class Meta:
        verbose_name = "ভাড়া চুক্তি"
        verbose_name_plural = "ভাড়া চুক্তি"
        ordering = ["-start_date", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["flat", "is_active"], name="one_active_tenancy_per_flat"),
            models.CheckConstraint(
                condition=Q(is_active=True) | Q(is_active__isnull=True),
                name="tenancy_is_active_true_or_null",
            ),
        ]

    def save(self, *args, **kwargs):
        self.is_active = None if self.status == self.Status.ENDED else True
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.flat}, {self.tenant.full_name}"

    @property
    def landlord(self):
        return self.flat.building.owner

    @property
    def landlord_id(self):
        return self.flat.building.owner_id

    def is_party(self, user):
        return user.pk in (self.tenant_id, self.landlord_id)


class TenantForm(TimeStampedModel):
    """থানার ভাড়াটিয়া তথ্য ফরম।"""

    class MaritalStatus(models.TextChoices):
        SINGLE = "single", "অবিবাহিত"
        MARRIED = "married", "বিবাহিত"
        WIDOWED = "widowed", "বিধবা/বিপত্নীক"
        DIVORCED = "divorced", "তালাকপ্রাপ্ত"

    tenancy = models.OneToOneField(Tenancy, on_delete=models.CASCADE, related_name="form", verbose_name="ভাড়া চুক্তি")
    father_name = models.CharField(max_length=150, verbose_name="পিতার নাম")
    birth_date = models.DateField(null=True, blank=True, verbose_name="জন্ম তারিখ")
    marital_status = models.CharField(max_length=10, choices=MaritalStatus.choices, blank=True, verbose_name="বৈবাহিক অবস্থা")
    permanent_address = models.TextField(verbose_name="স্থায়ী ঠিকানা")
    occupation = models.CharField(max_length=150, blank=True, verbose_name="পেশা")
    workplace_address = models.TextField(blank=True, verbose_name="কর্মস্থলের ঠিকানা")
    religion = models.CharField(max_length=50, blank=True, verbose_name="ধর্ম")
    education = models.CharField(max_length=150, blank=True, verbose_name="শিক্ষাগত যোগ্যতা")
    nid_encrypted = models.TextField(blank=True, verbose_name="NID নম্বর (এনক্রিপ্ট করা)")
    passport_encrypted = models.TextField(blank=True, verbose_name="পাসপোর্ট নম্বর (এনক্রিপ্ট করা)")
    emergency_name = models.CharField(max_length=150, blank=True, verbose_name="জরুরি যোগাযোগ (নাম)")
    emergency_relation = models.CharField(max_length=50, blank=True, verbose_name="জরুরি যোগাযোগ (সম্পর্ক)")
    emergency_phone = models.CharField(max_length=20, blank=True, verbose_name="জরুরি যোগাযোগ (ফোন)")
    previous_landlord = models.CharField(max_length=150, blank=True, verbose_name="আগের বাড়িওয়ালা")
    previous_landlord_phone = models.CharField(max_length=20, blank=True, verbose_name="আগের বাড়িওয়ালার ফোন")
    previous_address = models.TextField(blank=True, verbose_name="আগের ঠিকানা")
    previous_leave_reason = models.CharField(max_length=300, blank=True, verbose_name="আগের বাসা ছাড়ার কারণ")
    status = models.CharField(max_length=10, choices=ReviewStatus.choices, default=ReviewStatus.PENDING, verbose_name="অবস্থা")
    approved_at = models.DateTimeField(null=True, blank=True, verbose_name="অনুমোদনের সময়")

    def __str__(self):
        return f"থানার ফরম: {self.tenancy}"

    class Meta:
        verbose_name = "থানার ফরম"
        verbose_name_plural = "থানার ফরম"

    @property
    def nid(self):
        return crypto.decrypt(self.nid_encrypted)

    @nid.setter
    def nid(self, value):
        self.nid_encrypted = crypto.encrypt(value)

    @property
    def passport(self):
        return crypto.decrypt(self.passport_encrypted)

    @passport.setter
    def passport(self, value):
        self.passport_encrypted = crypto.encrypt(value)


class HouseholdMember(TimeStampedModel):
    """ফরমে দেওয়া পরিবারের সদস্য, গৃহকর্মী ও ড্রাইভার।"""

    class Kind(models.TextChoices):
        FAMILY = "family", "পরিবার/সঙ্গী সদস্য"
        DOMESTIC_HELP = "domestic_help", "গৃহকর্মী"
        DRIVER = "driver", "ড্রাইভার"

    form = models.ForeignKey(TenantForm, on_delete=models.CASCADE, related_name="members", verbose_name="থানার ফরম")
    kind = models.CharField(max_length=15, choices=Kind.choices, default=Kind.FAMILY, verbose_name="ধরন")
    name = models.CharField(max_length=150, verbose_name="নাম")
    age = models.PositiveSmallIntegerField(null=True, blank=True, verbose_name="বয়স")
    relation = models.CharField(max_length=50, blank=True, verbose_name="সম্পর্ক")
    occupation = models.CharField(max_length=150, blank=True, verbose_name="পেশা")
    phone = models.CharField(max_length=20, blank=True, verbose_name="ফোন")

    def __str__(self):
        return f"{self.name} ({self.relation})" if self.relation else self.name

    class Meta:
        verbose_name = "পরিবারের সদস্য"
        verbose_name_plural = "পরিবারের সদস্য"
        ordering = ["id"]


class TenantDocument(TimeStampedModel):
    """NID, ছবি, স্বাক্ষরিত ফরম ও চুক্তিপত্র।"""

    class Kind(models.TextChoices):
        NID_FRONT = "nid_front", "NID (সামনে)"
        NID_BACK = "nid_back", "NID (পেছনে)"
        PHOTO = "photo", "ছবি"
        SIGNED_FORM = "signed_form", "স্বাক্ষরিত থানার ফরম"
        AGREEMENT = "agreement", "ভাড়ার চুক্তিপত্র"

    tenancy = models.ForeignKey(Tenancy, on_delete=models.CASCADE, related_name="documents", verbose_name="ভাড়া চুক্তি")
    kind = models.CharField(max_length=15, choices=Kind.choices, verbose_name="ধরন")
    is_hard_copy = models.BooleanField(default=False, help_text="হাতে হাতে দিলে হ্যাঁ", verbose_name="হার্ড কপি")
    # Private storage: no public link; served only through a permission check.
    file = models.FileField(upload_to=tenant_document, storage=private_storage, blank=True, verbose_name="ফাইল")
    status = models.CharField(max_length=10, choices=ReviewStatus.choices, default=ReviewStatus.PENDING, verbose_name="অবস্থা")
    note = models.CharField(max_length=300, blank=True, verbose_name="মন্তব্য")
    approved_at = models.DateTimeField(null=True, blank=True, verbose_name="অনুমোদনের সময়")

    def __str__(self):
        return f"{self.get_kind_display()}, {self.tenancy}"

    class Meta:
        verbose_name = "কাগজপত্র"
        verbose_name_plural = "কাগজপত্র"
        ordering = ["kind", "-id"]
        constraints = [
            # Either a file is uploaded, or it was handed over as a hard copy.
            models.CheckConstraint(
                condition=(Q(is_hard_copy=True) & Q(file=""))
                | (Q(is_hard_copy=False) & ~Q(file="")),
                name="document_file_xor_hard_copy",
            ),
        ]
