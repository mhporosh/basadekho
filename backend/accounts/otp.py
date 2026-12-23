"""Phone verification by one-time code, kept in the cache (no extra table)."""
import hashlib
import hmac
import logging
import secrets

from django.conf import settings
from django.core.cache import cache

log = logging.getLogger(__name__)
MAX_ATTEMPTS = 5


def _key(user_id):
    return f"otp:{user_id}"


def _digest(code):
    return hmac.new(settings.SECRET_KEY.encode(), code.encode(), hashlib.sha256).hexdigest()


def send_sms(phone, text):
    """Plug an SMS gateway in here for production."""
    log.info("SMS to %s: %s", phone, text)


def issue(user):
    code = f"{secrets.randbelow(1_000_000):06d}"
    cache.set(_key(user.pk), {"h": _digest(code), "tries": 0}, settings.OTP_TTL_SECONDS)
    send_sms(user.phone, f"বাসা দেখো যাচাই কোড: {code}")
    return code


def check(user, code):
    data = cache.get(_key(user.pk))
    if not data or data["tries"] >= MAX_ATTEMPTS:
        return False
    if hmac.compare_digest(data["h"], _digest(str(code).strip())):
        cache.delete(_key(user.pk))
        return True
    data["tries"] += 1
    cache.set(_key(user.pk), data, settings.OTP_TTL_SECONDS)
    return False
