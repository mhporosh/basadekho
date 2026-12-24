import json

from django.shortcuts import render
from django.template.loader import render_to_string
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET


@never_cache
@require_GET
def admin_service_worker(request):
    """The admin's service worker, with its waiting page inside (so a changed page reaches browsers too)."""
    page = json.dumps(render_to_string("admin/waking.html"))
    return render(request, "admin/sw.js", {"page": page}, content_type="text/javascript; charset=utf-8")
