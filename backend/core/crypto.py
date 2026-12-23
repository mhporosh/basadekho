"""Encryption for sensitive text such as NID and passport numbers."""
import base64
import hashlib
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


@lru_cache(maxsize=1)
def _fernet():
    key = settings.FIELD_ENCRYPTION_KEY
    if not key:
        # Development only: settings refuse to start without a key when DEBUG is off.
        digest = hashlib.sha256(("varaduar-field:" + settings.SECRET_KEY).encode()).digest()
        key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt(value: str) -> str:
    if not value:
        return ""
    return _fernet().encrypt(value.encode()).decode()


def decrypt(token: str) -> str:
    if not token:
        return ""
    try:
        return _fernet().decrypt(token.encode()).decode()
    except InvalidToken:
        return ""


def mask(value: str, visible: int = 4) -> str:
    if not value:
        return ""
    return "•" * max(len(value) - visible, 0) + value[-visible:]
