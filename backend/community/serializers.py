from django.utils import timezone
from rest_framework import serializers

from accounts.serializers import PublicUserSerializer
from rentals.models import Tenancy

from .models import Notification, Report, Review


class ReviewSerializer(serializers.ModelSerializer):
    author = PublicUserSerializer(read_only=True)
    flat_label = serializers.SerializerMethodField()
    leave_reason = serializers.CharField(source="tenancy.leave_reason", read_only=True)
    can_reply = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = [
            "id", "tenancy", "author", "target", "rating", "comment", "reply", "is_hidden", "flat_label",
            "leave_reason", "can_reply", "created_at", "updated_at",
        ]
        read_only_fields = ["target", "reply", "is_hidden"]

    def get_flat_label(self, obj):
        f = obj.tenancy.flat
        return f"{f.building.name} - {f.flat_no}"

    def get_can_reply(self, obj):
        user = self.context["request"].user
        t = obj.tenancy
        other = t.tenant_id if obj.target == Review.Target.TENANT else t.flat.building.owner_id
        return user.pk == other

    def validate_rating(self, v):
        if not 1 <= v <= 5:
            raise serializers.ValidationError("Rating ১ থেকে ৫ এর মধ্যে দিন।")
        return v

    def validate_tenancy(self, tenancy: Tenancy):
        user = self.context["request"].user
        if self.instance:
            if tenancy != self.instance.tenancy:
                raise serializers.ValidationError("Tenancy বদলানো যাবে না।")
            return tenancy
        if not tenancy.is_party(user):
            # Only someone who really lived there (or let it) may review (design §7).
            raise serializers.ValidationError("এই বাসার Tenancy তে আপনি ছিলেন না।")
        if tenancy.status not in (Tenancy.Status.NOTICE_GIVEN, Tenancy.Status.ENDED):
            raise serializers.ValidationError("বাসা ছাড়ার নোটিশ দেওয়ার পর বা Tenancy শেষ হলে review দেওয়া যাবে।")
        if tenancy.start_date > timezone.localdate():
            raise serializers.ValidationError("বাসায় ওঠার আগে review দেওয়া যাবে না।")
        target = Review.Target.PROPERTY if user.pk == tenancy.tenant_id else Review.Target.TENANT
        if Review.objects.filter(tenancy=tenancy, target=target).exists():
            raise serializers.ValidationError("এই Tenancy তে আপনি আগেই review দিয়েছেন।")
        return tenancy


class ReplySerializer(serializers.Serializer):
    reply = serializers.CharField(max_length=2000)


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "kind", "data", "read_at", "created_at"]


class ReportSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = ["id", "listing", "review", "reported_user", "reason", "is_resolved", "created_at"]
        read_only_fields = ["is_resolved"]

    def validate(self, attrs):
        if not (attrs.get("listing") or attrs.get("review") or attrs.get("reported_user")):
            raise serializers.ValidationError("কোন পোস্ট, review বা ব্যবহারকারীর বিরুদ্ধে অভিযোগ, তা বলুন।")
        if attrs.get("reported_user") == self.context["request"].user:
            raise serializers.ValidationError("নিজের বিরুদ্ধে অভিযোগ করা যায় না।")
        return attrs
