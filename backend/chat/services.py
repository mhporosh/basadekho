from django.utils import timezone

from .models import Conversation, Message
from .realtime import push_to_user


def conversations_for(user):
    from django.db.models import Q

    return Conversation.objects.filter(Q(tenant=user) | Q(listing__flat__building__owner=user))


def send_message(conversation: Conversation, sender, body="", image=None, request=None):
    from .serializers import MessageSerializer

    msg = Message.objects.create(conversation=conversation, sender=sender, body=body or "", image=image or "")
    conversation.save(update_fields=["updated_at"])  # bumps the chat to the top of the list
    data = MessageSerializer(msg, context={"request": request}).data
    for uid in conversation.participant_ids():
        push_to_user(uid, {"type": "message", "message": data})
    return msg


def mark_read(conversation: Conversation, reader):
    now = timezone.now()
    n = conversation.messages.filter(read_at__isnull=True).exclude(sender=reader).update(read_at=now)
    if n:
        for uid in conversation.participant_ids():
            push_to_user(uid, {"type": "read", "conversation": conversation.pk, "reader": reader.pk, "read_at": now.isoformat()})
    return n
