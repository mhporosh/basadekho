from rest_framework.throttling import SimpleRateThrottle

from core.phone import normalize_phone


class PhoneRateThrottle(SimpleRateThrottle):
    """Limit login attempts per phone number.

    Many mobile users in Bangladesh share one IP behind the carrier's NAT, so a
    strict per-IP limit would lock out honest people. Guessing one account's
    password is limited here instead; the per-IP "login" scope stays loose.
    """

    scope = "login_phone"

    def get_cache_key(self, request, view):
        phone = normalize_phone(request.data.get("phone", "")) if hasattr(request, "data") else ""
        if not phone:
            return None
        return self.cache_format % {"scope": self.scope, "ident": phone}


class ResetPhoneThrottle(PhoneRateThrottle):
    scope = "reset_phone"
