from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("recurring-charges", views.RecurringChargeViewSet, basename="recurring-charge")
router.register("bills", views.BillViewSet, basename="bill")
router.register("payments", views.PaymentViewSet, basename="payment")
urlpatterns = router.urls
