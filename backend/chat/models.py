from django.conf import settings
from django.db import models

from core.models import TimeStampedModel
from core.uploads import message_image


class Conversation(TimeStampedModel):
    """একটি পোস্ট নিয়ে একজন ভাড়াটিয়া ও বাড়িওয়ালার chat।"""

    listing = models.ForeignKey("properties.Listing", on_delete=models.CASCADE, related_name="conversations", verbose_name="টু-লেট পোস্ট")
    tenant = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="conversations", verbose_name="ভাড়াটিয়া")

    def __str__(self):
        return f"{self.tenant}, {self.listing}"

    class Meta:
        verbose_name = "চ্যাট"
        verbose_name_plural = "চ্যাট"
        ordering = ["-updated_at"]
        constraints = [models.UniqueConstraint(fields=["listing", "tenant"], name="unique_conversation")]

    @property
    def landlord(self):
        return self.listing.flat.building.owner

    def participant_ids(self):
        return {self.tenant_id, self.listing.flat.building.owner_id}

    def other_party(self, user):
        return self.landlord if user.pk == self.tenant_id else self.tenant


class Message(TimeStampedModel):
    """Chat এর প্রতিটি মেসেজ।"""

    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name="messages", verbose_name="চ্যাট")
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="sent_messages", verbose_name="প্রেরক")
    body = models.TextField(blank=True, verbose_name="লেখা")
    image = models.ImageField(upload_to=message_image, blank=True, verbose_name="ছবি")
    read_at = models.DateTimeField(null=True, blank=True, verbose_name="পড়ার সময়")

    def __str__(self):
        return f"{self.sender}: {self.body[:40] or 'ছবি'}"

    class Meta:
        verbose_name = "মেসেজ"
        verbose_name_plural = "মেসেজ"
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["conversation", "read_at"])]
