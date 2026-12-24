from django.conf import settings
from django.utils import translation


class AdminInBangla:
    """The admin panel is always Bangla, whatever language the browser asks for."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not request.path.startswith("/admin/"):
            return self.get_response(request)
        translation.activate(settings.LANGUAGE_CODE)
        request.LANGUAGE_CODE = settings.LANGUAGE_CODE
        response = self.get_response(request)
        # Tells the admin's service worker that Django answered, not Render's "asleep" page (admin/sw.js).
        response["X-BasaDekho"] = "admin"
        return response
