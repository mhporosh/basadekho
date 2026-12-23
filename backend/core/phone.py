import re

from django.core.exceptions import ValidationError

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
BD_MOBILE = re.compile(r"^01[3-9]\d{8}$")


def normalize_phone(value: str) -> str:
    """Bring a Bangladeshi mobile number to the 01XXXXXXXXX form.

    Accepts Bangla digits, spaces, dashes and the +880 / 880 prefix.
    """
    if value is None:
        return ""
    v = re.sub(r"[\s\-()]", "", str(value).translate(BN_DIGITS))
    if v.startswith("+880"):
        v = "0" + v[4:]
    elif v.startswith("880"):
        v = "0" + v[3:]
    return v


def validate_bd_phone(value):
    if not BD_MOBILE.match(normalize_phone(value)):
        raise ValidationError("সঠিক মোবাইল নম্বর দিন (যেমন 01712345678)।")
