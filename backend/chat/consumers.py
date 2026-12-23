from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from .realtime import user_group


class UserConsumer(AsyncJsonWebsocketConsumer):
    """One socket per logged-in user: chat messages, read receipts, typing and notifications."""

    async def connect(self):
        user = self.scope.get("user")
        if not user or not user.is_authenticated:
            await self.close(code=4401)
            return
        self.user = user
        self.group = user_group(user.pk)
        await self.channel_layer.group_add(self.group, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if hasattr(self, "group"):
            await self.channel_layer.group_discard(self.group, self.channel_name)

    async def receive_json(self, content, **kwargs):
        kind = content.get("type")
        conv_id = content.get("conversation")
        if kind == "ping":
            await self.send_json({"type": "pong"})
            return
        if not conv_id:
            return
        if kind == "message" and (content.get("body") or "").strip():
            await self.send_chat(conv_id, content["body"][:5000])
        elif kind == "typing":
            other = await self.other_party(conv_id)
            if other:
                await self.channel_layer.group_send(
                    user_group(other),
                    {"type": "push", "payload": {"type": "typing", "conversation": conv_id, "user": self.user.pk}},
                )
        elif kind == "read":
            await self.mark_read(conv_id)

    async def push(self, event):
        await self.send_json(event["payload"])

    @database_sync_to_async
    def _conversation(self, conv_id):
        from .services import conversations_for

        return conversations_for(self.user).select_related("listing__flat__building").filter(pk=conv_id).first()

    async def other_party(self, conv_id):
        conv = await self._conversation(conv_id)
        if not conv:
            return None
        return (conv.participant_ids() - {self.user.pk}).pop()

    @database_sync_to_async
    def _send(self, conv, body):
        from .services import send_message

        send_message(conv, self.user, body)

    async def send_chat(self, conv_id, body):
        conv = await self._conversation(conv_id)
        if conv:
            await self._send(conv, body)

    @database_sync_to_async
    def _mark_read(self, conv):
        from .services import mark_read

        mark_read(conv, self.user)

    async def mark_read(self, conv_id):
        conv = await self._conversation(conv_id)
        if conv:
            await self._mark_read(conv)
