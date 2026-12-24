from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from core import cron, views

admin.site.site_header = "বাসা দেখো অ্যাডমিন"
admin.site.site_title = "বাসা দেখো অ্যাডমিন"
admin.site.index_title = "পরিচালনা"
admin.site.site_url = settings.FRONTEND_URL

urlpatterns = [
    path("admin-sw.js", views.admin_service_worker, name="admin-sw"),
    path("admin/", admin.site.urls),
    path("api/health/", cron.health),
    path("api/cron/<slug:job>/", cron.run_job),
    path("api/auth/", include("accounts.urls")),
    path("api/", include("properties.urls")),
    path("api/", include("chat.urls")),
    path("api/", include("rentals.urls")),
    path("api/", include("billing.urls")),
    path("api/", include("community.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
