from asgiref.sync import async_to_sync
from channels.testing import WebsocketCommunicator
from django.test import TransactionTestCase
from rest_framework_simplejwt.tokens import AccessToken

from core.testing import BaseAPITest


class ChatRestTests(BaseAPITest):
    def test_chat_between_tenant_and_landlord(self):
        r = self.as_(self.tenant).post("/api/conversations/", {"listing": self.listing.id})
        self.assertEqual(r.status_code, 201, r.data)
        cid = r.data["id"]
        self.as_(self.tenant).post(f"/api/conversations/{cid}/messages/", {"body": "বাসাটা কি খালি?"})
        convs = self.as_(self.landlord).get("/api/conversations/").data
        self.assertEqual(convs[0]["unread_count"], 1)
        self.as_(self.landlord).post(f"/api/conversations/{cid}/read/")
        self.assertEqual(self.as_(self.landlord).get("/api/conversations/").data[0]["unread_count"], 0)
        self.assertEqual(self.as_(self.other).get(f"/api/conversations/{cid}/messages/").status_code, 404)
        self.assertEqual(self.as_(self.tenant).post(f"/api/conversations/{cid}/messages/", {"body": " "}).status_code, 400)


class SocketTests(TransactionTestCase):
    def test_socket_auth_and_push(self):
        from accounts.models import User
        from chat.realtime import push_to_user
        from config.asgi import application

        u = User.objects.create_user("01755555555", "pass12345word", full_name="u")

        async def run():
            bad = WebsocketCommunicator(application, "/ws/?token=nope", headers=[(b"origin", b"http://localhost")])
            ok, code = await bad.connect()
            self.assertFalse(ok)
            comm = WebsocketCommunicator(application, f"/ws/?token={AccessToken.for_user(u)}",
                                         headers=[(b"origin", b"http://localhost")])
            ok, _ = await comm.connect()
            self.assertTrue(ok)
            await comm.send_json_to({"type": "ping"})
            self.assertEqual((await comm.receive_json_from())["type"], "pong")
            from channels.db import database_sync_to_async

            await database_sync_to_async(push_to_user)(u.pk, {"type": "notification", "x": 1})
            self.assertEqual((await comm.receive_json_from())["x"], 1)
            await comm.disconnect()

        async_to_sync(run)()
