"""The site's artwork (frontend/public/brand) for the admin: the header logo and the waiting page's house."""
import os
import xml.etree.ElementTree as ET
from functools import lru_cache

from django import template
from django.contrib.staticfiles import finders
from django.utils.html import format_html
from django.utils.safestring import mark_safe

register = template.Library()

SVG_NS = "http://www.w3.org/2000/svg"
CREAM, LIGHT_ORANGE = "#FBF5E9", "#E08A55"


@lru_cache(maxsize=1)
def _light_logo() -> str:
    """Logo recoloured for the dark wood header (same colours as the site's header)."""
    # os.path.join: on Windows the finder only matches the "site" prefix with a backslash.
    path = finders.find(os.path.join("site", "brand", "basadekho-logo.svg"))
    if not path:
        return ""
    ET.register_namespace("", SVG_NS)
    root = ET.parse(path).getroot()
    by_id = {el.get("id"): el for el in root.iter() if el.get("id")}
    try:
        by_id["home-search"][0].set("fill", CREAM)  # the house; the magnifier keeps its orange
        by_id["wordmark"].set("fill", CREAM)  # বাসা
        by_id["path2"].set("fill", LIGHT_ORANGE)  # দেখো
    except (KeyError, IndexError):
        return ""
    for title in root.findall(f"{{{SVG_NS}}}title"):
        root.remove(title)
    for attr in ("width", "height", "aria-labelledby"):
        root.attrib.pop(attr, None)
    root.set("viewBox", "30 28 895 197")  # cropped to the drawn area
    root.set("class", "bd-logo")
    root.set("aria-label", "বাসা দেখো")
    return ET.tostring(root, encoding="unicode")


@register.simple_tag
def basadekho_logo():
    svg = _light_logo()
    return mark_safe(svg) if svg else format_html('<span class="bd-logo-text">বাসা দেখো</span>')


@register.simple_tag
def waking_house():
    """The animated house, inline: the waiting page is shown while the server can't serve files."""
    path = finders.find(os.path.join("site", "brand", "waking.svg"))
    if not path:
        return ""
    with open(path, encoding="utf-8") as f:
        return mark_safe(f.read())
