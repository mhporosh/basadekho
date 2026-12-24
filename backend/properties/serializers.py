from django.db.models import Q
from rest_framework import serializers

from accounts.serializers import PublicUserSerializer

from .models import Area, Building, Flat, Listing, ListingImage


class AreaSerializer(serializers.ModelSerializer):
    has_children = serializers.SerializerMethodField()

    class Meta:
        model = Area
        fields = ["id", "parent", "level", "name_bn", "name_en", "has_children"]

    def get_has_children(self, obj):
        if hasattr(obj, "child_count"):
            return obj.child_count > 0
        return obj.children.exists()


class AreaPathMixin:
    def area_path(self, area):
        return [{"id": a.id, "level": a.level, "name_bn": a.name_bn, "name_en": a.name_en} for a in area.path()]


class BuildingSerializer(AreaPathMixin, serializers.ModelSerializer):
    area_path = serializers.SerializerMethodField()
    flat_count = serializers.IntegerField(source="flats.count", read_only=True)

    class Meta:
        model = Building
        fields = [
            "id", "area", "area_path", "name", "address", "latitude", "longitude", "total_floors",
            "has_lift", "has_guard", "has_generator", "has_parking", "flat_count", "created_at",
        ]

    def get_area_path(self, obj):
        return self.area_path(obj.area)


class FlatSerializer(serializers.ModelSerializer):
    building_name = serializers.CharField(source="building.name", read_only=True)
    current_tenancy = serializers.SerializerMethodField()
    open_listing = serializers.SerializerMethodField()

    class Meta:
        model = Flat
        fields = [
            "id", "building", "building_name", "flat_no", "floor", "size_sqft", "bedrooms", "bathrooms",
            "balconies", "has_drawing", "has_dining", "gas_type", "current_tenancy", "open_listing", "created_at",
        ]

    def validate_building(self, building):
        if building.owner_id != self.context["request"].user.pk:
            raise serializers.ValidationError("এটি আপনার বাড়ি নয়।")
        return building

    def validate(self, attrs):
        building = attrs.get("building") or self.instance.building
        floor = attrs.get("floor", self.instance.floor if self.instance else 0)
        if floor > building.total_floors:
            raise serializers.ValidationError({"floor": "বাড়ির মোট তলার চেয়ে বেশি।"})
        return attrs

    def get_current_tenancy(self, obj):
        t = obj.active_tenancy()
        if not t:
            return None
        return {"id": t.id, "tenant_name": t.tenant.full_name, "status": t.status, "start_date": t.start_date}

    def get_open_listing(self, obj):
        listing = obj.listings.filter(status__in=Listing.OPEN_STATUSES).order_by("-id").first()
        return {"id": listing.id, "status": listing.status, "title": listing.title} if listing else None


class ListingImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ListingImage
        fields = ["id", "image", "caption", "sort_order"]


class FlatSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Flat
        fields = [
            "id", "flat_no", "floor", "size_sqft", "bedrooms", "bathrooms", "balconies",
            "has_drawing", "has_dining", "gas_type",
        ]


class BuildingSummarySerializer(AreaPathMixin, serializers.ModelSerializer):
    area_path = serializers.SerializerMethodField()

    class Meta:
        model = Building
        fields = [
            "id", "name", "address", "latitude", "longitude", "total_floors", "area_path",
            "has_lift", "has_guard", "has_generator", "has_parking",
        ]

    def get_area_path(self, obj):
        return self.area_path(obj.area)


class ListingListSerializer(serializers.ModelSerializer):
    cover = serializers.SerializerMethodField()
    flat = FlatSummarySerializer(read_only=True)
    building = BuildingSummarySerializer(source="flat.building", read_only=True)
    avg_rating = serializers.FloatField(read_only=True, default=None)
    review_count = serializers.IntegerField(read_only=True, default=0)
    is_saved = serializers.BooleanField(read_only=True, default=False)
    is_owner = serializers.SerializerMethodField()

    class Meta:
        model = Listing
        fields = [
            "id", "title", "rent", "advance", "available_from", "tenant_type", "status", "cover",
            "flat", "building", "avg_rating", "review_count", "is_saved", "is_owner", "created_at",
        ]

    def get_cover(self, obj):
        images = list(obj.images.all())
        if not images:
            return None
        request = self.context.get("request")
        url = images[0].image.url
        return request.build_absolute_uri(url) if request else url

    def get_is_owner(self, obj):
        user = self.context["request"].user
        return user.is_authenticated and obj.flat.building.owner_id == user.pk


class ListingDetailSerializer(ListingListSerializer):
    images = ListingImageSerializer(many=True, read_only=True)
    landlord = serializers.SerializerMethodField()
    reviews = serializers.SerializerMethodField()
    my_request = serializers.SerializerMethodField()
    conversation_id = serializers.SerializerMethodField()

    class Meta(ListingListSerializer.Meta):
        fields = ListingListSerializer.Meta.fields + [
            "description", "images", "landlord", "reviews", "my_request", "conversation_id", "updated_at",
        ]

    def get_landlord(self, obj):
        """বাড়িওয়ালার নাম, ফোন ও ছবি শুধু login করা ব্যবহারকারীরা দেখবেন।"""
        if not self.context["request"].user.is_authenticated:
            return None
        return PublicUserSerializer(obj.flat.building.owner, context=self.context).data

    def get_reviews(self, obj):
        """আগের ভাড়াটিয়াদের review: rating, মন্তব্য ও বাসা ছাড়ার কারণ।"""
        from community.models import Review

        qs = (
            Review.objects.filter(tenancy__flat=obj.flat, target=Review.Target.PROPERTY, is_hidden=False)
            .select_related("tenancy", "author")
            .order_by("-created_at")[:50]
        )
        return [
            {
                "id": r.id,
                "rating": r.rating,
                "comment": r.comment,
                "reply": r.reply,
                "author_name": r.author.full_name,
                "leave_reason": r.tenancy.leave_reason,
                "stayed_from": r.tenancy.start_date,
                "stayed_to": r.tenancy.end_date,
                "created_at": r.created_at,
            }
            for r in qs
        ]

    def get_my_request(self, obj):
        user = self.context["request"].user
        if not user.is_authenticated:
            return None
        r = obj.requests.filter(tenant=user).order_by("-id").first()
        return {"id": r.id, "status": r.status} if r else None

    def get_conversation_id(self, obj):
        user = self.context["request"].user
        if not user.is_authenticated:
            return None
        c = obj.conversations.filter(Q(tenant=user)).values_list("id", flat=True).first()
        return c


class ListingWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Listing
        fields = ["id", "flat", "title", "description", "rent", "advance", "available_from", "tenant_type", "status"]

    def validate_flat(self, flat):
        if flat.building.owner_id != self.context["request"].user.pk:
            raise serializers.ValidationError("এটি আপনার ফ্ল্যাট নয়।")
        if self.instance and self.instance.flat_id != flat.id:
            raise serializers.ValidationError("পোস্টের ফ্ল্যাট বদলানো যাবে না।")
        return flat

    def validate_status(self, value):
        if value == Listing.Status.RENTED:
            raise serializers.ValidationError("রিকোয়েস্ট কনফার্ম করলে পোস্ট নিজে থেকেই “ভাড়া হয়ে গেছে” হবে।")
        if self.instance and self.instance.status == Listing.Status.RENTED:
            raise serializers.ValidationError("ভাড়া হয়ে যাওয়া পোস্ট আর চালু করা যাবে না, নতুন পোস্ট দিন।")
        return value

    def validate_rent(self, value):
        if value <= 0:
            raise serializers.ValidationError("ভাড়া শূন্যের বেশি হতে হবে।")
        return value

    def validate(self, attrs):
        flat = attrs.get("flat") or self.instance.flat
        if not self.instance:
            if flat.listings.filter(status__in=Listing.OPEN_STATUSES).exists():
                raise serializers.ValidationError(
                    "এই ফ্ল্যাটের একটি পোস্ট আগেই আছে। সেটি এডিট করুন, অথবা ভাড়া হয়ে গেলে নতুন পোস্ট দিন।"
                )
        if attrs.get("status") == Listing.Status.ACTIVE:
            from rentals.models import Tenancy

            t = flat.active_tenancy()
            if t and t.status != Tenancy.Status.NOTICE_GIVEN:
                raise serializers.ValidationError(
                    "ফ্ল্যাটে এখন ভাড়াটিয়া আছেন। তিনি নোটিশ দিলে বা ভাড়া শেষ হলে পোস্ট চালু করা যাবে।"
                )
        return attrs
