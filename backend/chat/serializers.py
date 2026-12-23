from rest_framework import serializers

from accounts.serializers import PublicUserSerializer

from .models import Conversation, Message


class MessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Message
        fields = ["id", "conversation", "sender", "body", "image", "read_at", "created_at"]
        read_only_fields = ["id", "conversation", "sender", "read_at", "created_at"]

    def validate(self, attrs):
        if not (attrs.get("body", "").strip() or attrs.get("image")):
            raise serializers.ValidationError("মেসেজ লিখুন বা ছবি দিন।")
        return attrs


class ConversationSerializer(serializers.ModelSerializer):
    other_party = serializers.SerializerMethodField()
    listing_title = serializers.CharField(source="listing.title", read_only=True)
    listing_status = serializers.CharField(source="listing.status", read_only=True)
    am_landlord = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Conversation
        fields = [
            "id", "listing", "listing_title", "listing_status", "tenant", "other_party", "am_landlord",
            "last_message", "unread_count", "updated_at",
        ]
        read_only_fields = ["tenant"]

    def get_other_party(self, obj):
        return PublicUserSerializer(obj.other_party(self.context["request"].user), context=self.context).data

    def get_am_landlord(self, obj):
        return obj.listing.flat.building.owner_id == self.context["request"].user.pk

    def get_last_message(self, obj):
        m = obj.messages.order_by("-id").first()
        if not m:
            return None
        return {"body": m.body, "has_image": bool(m.image), "sender": m.sender_id, "created_at": m.created_at}
