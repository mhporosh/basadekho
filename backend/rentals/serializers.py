from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from accounts.serializers import PublicUserSerializer
from properties.models import Listing

from .models import HouseholdMember, LeaveReason, RentRequest, ReviewStatus, Tenancy, TenantDocument, TenantForm


class RentRequestSerializer(serializers.ModelSerializer):
    tenant = PublicUserSerializer(read_only=True)
    landlord = PublicUserSerializer(source="listing.flat.building.owner", read_only=True)
    listing_title = serializers.CharField(source="listing.title", read_only=True)
    listing_rent = serializers.DecimalField(source="listing.rent", max_digits=10, decimal_places=2, read_only=True)
    am_landlord = serializers.SerializerMethodField()
    tenancy_id = serializers.SerializerMethodField()

    class Meta:
        model = RentRequest
        fields = [
            "id", "listing", "listing_title", "listing_rent", "tenant", "landlord", "am_landlord", "message",
            "move_in_date", "status", "decided_at", "tenancy_id", "created_at",
        ]
        read_only_fields = ["status", "decided_at"]

    def get_am_landlord(self, obj):
        return obj.listing.flat.building.owner_id == self.context["request"].user.pk

    def get_tenancy_id(self, obj):
        t = getattr(obj, "tenancy", None)
        return t.id if t else None

    def validate_listing(self, listing):
        user = self.context["request"].user
        if listing.flat.building.owner_id == user.pk:
            raise serializers.ValidationError("নিজের পোস্টে রিকোয়েস্ট পাঠানো যায় না।")
        if listing.status != Listing.Status.ACTIVE:
            raise serializers.ValidationError("এই পোস্টটি এখন চালু নেই।")
        if listing.requests.filter(tenant=user, status=RentRequest.Status.PENDING).exists():
            raise serializers.ValidationError("এই পোস্টে আপনার একটি রিকোয়েস্ট আগেই অপেক্ষমাণ আছে।")
        return listing

    def validate_move_in_date(self, value):
        if value and value < timezone.localdate():
            raise serializers.ValidationError("আজকের পরের তারিখ দিন।")
        return value


class TenancySerializer(serializers.ModelSerializer):
    tenant = PublicUserSerializer(read_only=True)
    landlord = PublicUserSerializer(source="flat.building.owner", read_only=True)
    flat_no = serializers.CharField(source="flat.flat_no", read_only=True)
    floor = serializers.IntegerField(source="flat.floor", read_only=True)
    building_name = serializers.CharField(source="flat.building.name", read_only=True)
    address = serializers.CharField(source="flat.building.address", read_only=True)
    am_landlord = serializers.SerializerMethodField()
    form_status = serializers.SerializerMethodField()
    documents_summary = serializers.SerializerMethodField()
    my_review_id = serializers.SerializerMethodField()

    class Meta:
        model = Tenancy
        fields = [
            "id", "flat", "flat_no", "floor", "building_name", "address", "tenant", "landlord", "am_landlord",
            "request", "monthly_rent", "advance_paid", "start_date", "end_date", "status", "leave_reason",
            "is_active", "form_status", "documents_summary", "my_review_id", "created_at",
        ]
        read_only_fields = fields

    def get_am_landlord(self, obj):
        return obj.flat.building.owner_id == self.context["request"].user.pk

    def get_form_status(self, obj):
        form = getattr(obj, "form", None)
        return form.status if form else None

    def get_documents_summary(self, obj):
        out = {}
        for d in obj.documents.all():
            out.setdefault(d.kind, d.status)
        return out

    def get_my_review_id(self, obj):
        user = self.context["request"].user
        for r in obj.reviews.all():
            if r.author_id == user.pk:
                return r.id
        return None


class NoticeSerializer(serializers.Serializer):
    end_date = serializers.DateField()
    leave_reason = serializers.ChoiceField(choices=LeaveReason.choices, required=False, allow_blank=True)


class EndSerializer(serializers.Serializer):
    end_date = serializers.DateField(required=False)
    leave_reason = serializers.ChoiceField(choices=LeaveReason.choices, required=False, allow_blank=True)


class HouseholdMemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = HouseholdMember
        fields = ["id", "kind", "name", "age", "relation", "occupation", "phone"]


class TenantFormSerializer(serializers.ModelSerializer):
    members = HouseholdMemberSerializer(many=True, required=False)
    # Plain numbers in and out; only the encrypted text is stored. Only the
    # tenant and that tenancy's landlord can ever reach this serializer.
    nid = serializers.CharField(required=False, allow_blank=True, max_length=30)
    passport = serializers.CharField(required=False, allow_blank=True, max_length=30)

    class Meta:
        model = TenantForm
        fields = [
            "id", "tenancy", "father_name", "birth_date", "marital_status", "permanent_address", "occupation",
            "workplace_address", "religion", "education", "nid", "passport", "emergency_name",
            "emergency_relation", "emergency_phone", "previous_landlord", "previous_landlord_phone",
            "previous_address", "previous_leave_reason", "members", "status", "approved_at", "updated_at",
        ]
        read_only_fields = ["tenancy", "status", "approved_at"]

    def validate_nid(self, value):
        v = "".join(ch for ch in value if ch.isdigit())
        if value and len(v) not in (10, 13, 17):
            raise serializers.ValidationError("NID নম্বর ১০, ১৩ বা ১৭ সংখ্যার হয়।")
        return v

    def validate(self, attrs):
        if self.instance is None and not (attrs.get("nid") or attrs.get("passport")):
            raise serializers.ValidationError("NID অথবা পাসপোর্ট নম্বর দিন।")
        return attrs

    @transaction.atomic
    def save_for(self, tenancy):
        data = dict(self.validated_data)
        members = data.pop("members", None)
        nid = data.pop("nid", None)
        passport = data.pop("passport", None)
        form = self.instance or TenantForm(tenancy=tenancy)
        for k, v in data.items():
            setattr(form, k, v)
        if nid is not None:
            form.nid = nid
        if passport is not None:
            form.passport = passport
        form.status = ReviewStatus.PENDING
        form.approved_at = None
        form.save()
        if members is not None:
            form.members.all().delete()
            HouseholdMember.objects.bulk_create(HouseholdMember(form=form, **m) for m in members)
        self.instance = form
        return form

    def to_representation(self, obj):
        data = super().to_representation(obj)
        data["nid"] = obj.nid
        data["passport"] = obj.passport
        return data


class TenantDocumentSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True, required=False)
    has_file = serializers.SerializerMethodField()
    file_name = serializers.SerializerMethodField()

    class Meta:
        model = TenantDocument
        fields = [
            "id", "tenancy", "kind", "is_hard_copy", "file", "has_file", "file_name", "status", "note",
            "approved_at", "created_at",
        ]
        read_only_fields = ["tenancy", "status", "note", "approved_at"]

    MAX_SIZE = 8 * 1024 * 1024
    ALLOWED = (".jpg", ".jpeg", ".png", ".webp", ".pdf")

    def get_has_file(self, obj):
        return bool(obj.file)

    def get_file_name(self, obj):
        return obj.file.name.rsplit("/", 1)[-1] if obj.file else ""

    def validate_file(self, f):
        if f.size > self.MAX_SIZE:
            raise serializers.ValidationError("ফাইল ৮ MB এর বেশি হতে পারবে না।")
        if not f.name.lower().endswith(self.ALLOWED):
            raise serializers.ValidationError("শুধু ছবি (jpg, png, webp) বা PDF দেওয়া যাবে।")
        return f

    def validate(self, attrs):
        has_file = bool(attrs.get("file"))
        hard = attrs.get("is_hard_copy", False)
        if has_file == hard:
            raise serializers.ValidationError("ফাইল আপলোড করুন, অথবা হার্ড কপি সরাসরি দিয়েছেন চিহ্ন দিন (যেকোনো একটি)।")
        return attrs
