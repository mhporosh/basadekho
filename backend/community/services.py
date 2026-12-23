from django.db import transaction

from chat.realtime import push_to_user

from .models import Notification


def notify(user, kind, **data):
    """Store a notification and push it live once the transaction commits."""
    n = Notification.objects.create(user=user, kind=kind, data=data)

    def _push():
        from .serializers import NotificationSerializer

        push_to_user(n.user_id, {"type": "notification", "notification": NotificationSerializer(n).data})

    transaction.on_commit(_push)
    return n
