from django.conf import settings
from django.db import models

from core.models import TimeStampedModel
from core.uploads import listing_image


class Area(TimeStampedModel):
    """বিভাগ, জেলা, থানা, এলাকা।"""

    class Level(models.TextChoices):
        DIVISION = "division", "বিভাগ"
        DISTRICT = "district", "জেলা"
        THANA = "thana", "থানা/উপজেলা"
        AREA = "area", "এলাকা"

    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.CASCADE, related_name="children", verbose_name="যার অধীনে")
    level = models.CharField(max_length=10, choices=Level.choices, verbose_name="স্তর")
    name_bn = models.CharField(max_length=100, verbose_name="নাম (বাংলা)")
    name_en = models.CharField(max_length=100, verbose_name="নাম (ইংরেজি)")

    class Meta:
        verbose_name = "এলাকা"
        verbose_name_plural = "এলাকা"
        ordering = ["name_bn"]
        constraints = [
            models.UniqueConstraint(fields=["parent", "name_en"], name="unique_area_name_in_parent"),
        ]

    def __str__(self):
        return self.name_bn

    def path(self):
        """From the top level down to this area."""
        out, node = [], self
        while node is not None:
            out.append(node)
            node = node.parent
        return list(reversed(out))

    @classmethod
    def descendant_ids(cls, area_id):
        ids, frontier = {area_id}, [area_id]
        while frontier:
            frontier = list(cls.objects.filter(parent_id__in=frontier).values_list("id", flat=True))
            ids.update(frontier)
        return ids


class Building(TimeStampedModel):
    """একটি বাড়ি ও তার সাধারণ সুবিধা।"""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="buildings", verbose_name="মালিক")
    area = models.ForeignKey(Area, on_delete=models.PROTECT, related_name="buildings", verbose_name="এলাকা")
    name = models.CharField(max_length=150, verbose_name="নাম")
    address = models.CharField(max_length=300, verbose_name="ঠিকানা")
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True, verbose_name="অক্ষাংশ")
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True, verbose_name="দ্রাঘিমাংশ")
    total_floors = models.PositiveSmallIntegerField(default=1, verbose_name="মোট তলা")
    has_lift = models.BooleanField(default=False, verbose_name="লিফট আছে")
    has_guard = models.BooleanField(default=False, verbose_name="দারোয়ান আছে")
    has_generator = models.BooleanField(default=False, verbose_name="জেনারেটর আছে")
    has_parking = models.BooleanField(default=False, verbose_name="পার্কিং আছে")

    class Meta:
        verbose_name = "বাড়ি"
        verbose_name_plural = "বাড়ি"
        ordering = ["-created_at"]

    def __str__(self):
        return self.name


class Flat(TimeStampedModel):
    """বাড়ির একটি ফ্ল্যাট ও তার মাপ, রুম ইত্যাদি।"""

    class GasType(models.TextChoices):
        LINE = "line", "লাইনের গ্যাস"
        CYLINDER = "cylinder", "সিলিন্ডার"
        NONE = "none", "নেই"

    building = models.ForeignKey(Building, on_delete=models.CASCADE, related_name="flats", verbose_name="বাড়ি")
    flat_no = models.CharField(max_length=20, verbose_name="ফ্ল্যাট নম্বর")
    floor = models.SmallIntegerField(default=0, verbose_name="তলা")
    size_sqft = models.PositiveIntegerField(null=True, blank=True, verbose_name="মাপ (বর্গফুট)")
    bedrooms = models.PositiveSmallIntegerField(default=1, verbose_name="বেডরুম")
    bathrooms = models.PositiveSmallIntegerField(default=1, verbose_name="বাথরুম")
    balconies = models.PositiveSmallIntegerField(default=0, verbose_name="বারান্দা")
    has_drawing = models.BooleanField(default=False, verbose_name="ড্রয়িং রুম আছে")
    has_dining = models.BooleanField(default=False, verbose_name="ডাইনিং আছে")
    gas_type = models.CharField(max_length=10, choices=GasType.choices, default=GasType.LINE, verbose_name="গ্যাসের ধরন")

    class Meta:
        verbose_name = "ফ্ল্যাট"
        verbose_name_plural = "ফ্ল্যাট"
        ordering = ["building_id", "floor", "flat_no"]
        constraints = [
            models.UniqueConstraint(fields=["building", "flat_no"], name="unique_flat_no_in_building"),
        ]

    def __str__(self):
        return f"{self.building.name} - {self.flat_no}"

    @property
    def owner(self):
        return self.building.owner

    def active_tenancy(self):
        return self.tenancies.filter(is_active=True).first()


class Listing(TimeStampedModel):
    """একটি টু-লেট পোস্ট। ফ্ল্যাট আবার খালি হলে নতুন পোস্ট হয়।"""

    class TenantType(models.TextChoices):
        ANY = "any", "যেকোনো"
        FAMILY = "family", "ফ্যামিলি"
        BACHELOR_MALE = "bachelor_male", "ব্যাচেলর (পুরুষ)"
        BACHELOR_FEMALE = "bachelor_female", "ব্যাচেলর (মহিলা)"

    class Status(models.TextChoices):
        DRAFT = "draft", "খসড়া"
        ACTIVE = "active", "চালু"
        PAUSED = "paused", "স্থগিত"
        RENTED = "rented", "ভাড়া হয়ে গেছে"

    OPEN_STATUSES = (Status.DRAFT, Status.ACTIVE, Status.PAUSED)

    flat = models.ForeignKey(Flat, on_delete=models.CASCADE, related_name="listings", verbose_name="ফ্ল্যাট")
    title = models.CharField(max_length=200, verbose_name="শিরোনাম")
    description = models.TextField(blank=True, verbose_name="বিবরণ")
    rent = models.DecimalField(max_digits=10, decimal_places=2, verbose_name="মাসিক ভাড়া")
    advance = models.DecimalField(max_digits=10, decimal_places=2, default=0, verbose_name="অগ্রিম")
    available_from = models.DateField(verbose_name="কবে থেকে খালি")
    tenant_type = models.CharField(max_length=20, choices=TenantType.choices, default=TenantType.ANY, verbose_name="কাদের জন্য")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT, verbose_name="অবস্থা")

    class Meta:
        verbose_name = "টু-লেট পোস্ট"
        verbose_name_plural = "টু-লেট পোস্ট"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "rent"]), models.Index(fields=["status", "available_from"])]

    def __str__(self):
        return self.title

    @property
    def landlord(self):
        return self.flat.building.owner


class ListingImage(TimeStampedModel):
    """টু-লেট পোস্টের ছবি।"""

    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name="images", verbose_name="টু-লেট পোস্ট")
    image = models.ImageField(upload_to=listing_image, verbose_name="ছবি")
    caption = models.CharField(max_length=100, blank=True, verbose_name="ছবির বিবরণ")
    sort_order = models.PositiveSmallIntegerField(default=0, verbose_name="ক্রম")

    def __str__(self):
        return f"ছবি {self.sort_order + 1}" + (f": {self.caption}" if self.caption else "")

    class Meta:
        verbose_name = "পোস্টের ছবি"
        verbose_name_plural = "পোস্টের ছবি"
        ordering = ["sort_order", "id"]


class SavedListing(TimeStampedModel):
    """ভাড়াটিয়ার সেভ করা পোস্ট।"""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_listings", verbose_name="ব্যবহারকারী")
    listing = models.ForeignKey(Listing, on_delete=models.CASCADE, related_name="saved_by", verbose_name="টু-লেট পোস্ট")

    def __str__(self):
        return f"{self.user} → {self.listing}"

    class Meta:
        verbose_name = "সেভ করা পোস্ট"
        verbose_name_plural = "সেভ করা পোস্ট"
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["user", "listing"], name="unique_saved_listing")]
