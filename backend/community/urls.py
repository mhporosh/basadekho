from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("reviews", views.ReviewViewSet, basename="review")
router.register("notifications", views.NotificationViewSet, basename="notification")
router.register("reports", views.ReportViewSet, basename="report")
urlpatterns = router.urls
