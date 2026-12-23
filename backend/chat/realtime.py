"""Push events to a user's open browser tabs over the WebSocket."""
import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

log = logging.getLogger(__name__)


def user_group(user_id):
    return f"user_{user_id}"


def push_to_user(user_id, payload):
    layer = get_channel_layer()
    if layer is None:
        return
    try:
        async_to_sync(layer.group_send)(user_group(user_id), {"type": "push", "payload": payload})
    except Exception:  # realtime push must never break the request
        log.exception("websocket push failed")
