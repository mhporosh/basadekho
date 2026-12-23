from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("rent-requests", views.RentRequestViewSet, basename="rent-request")
router.register("tenancies", views.TenancyViewSet, basename="tenancy")
router.register("tenant-documents", views.TenantDocumentViewSet, basename="tenant-document")
urlpatterns = router.urls
