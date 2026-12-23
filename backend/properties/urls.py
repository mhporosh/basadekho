from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("areas", views.AreaViewSet, basename="area")
router.register("buildings", views.BuildingViewSet, basename="building")
router.register("flats", views.FlatViewSet, basename="flat")
router.register("listings", views.ListingViewSet, basename="listing")
router.register("listing-images", views.ListingImageViewSet, basename="listing-image")

urlpatterns = router.urls
