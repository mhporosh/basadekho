from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from rentals.models import RentRequest

from .models import Notification, Report, Review
from .serializers import NotificationSerializer, ReplySerializer, ReportSerializer, ReviewSerializer
from .services import notify

K = Notification.Kind


class ReviewViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                    mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Reviews about a home are open to every logged-in user. Reviews about a tenant are seen only by
    their author, the tenant, and landlords who got a rent request from that tenant (design §11)."""

    serializer_class = ReviewSerializer
    filterset_fields = ["tenancy", "target"]

    def get_queryset(self):
        u = self.request.user
        asked_me = RentRequest.objects.filter(tenant=OuterRef("tenancy__tenant"), listing__flat__building__owner=u)
        visible = (
            Q(target=Review.Target.PROPERTY, is_hidden=False)
            | Q(target=Review.Target.TENANT, is_hidden=False, landlord_was_asked=True)
            | Q(author=u)
            | Q(tenancy__tenant=u, is_hidden=False)
            | Q(tenancy__flat__building__owner=u, is_hidden=False)
        )
        return (
            Review.objects.select_related("author", "tenancy__flat__building")
            .annotate(landlord_was_asked=Exists(asked_me))
            .filter(visible)
        )

    def perform_create(self, s):
        tenancy = s.validated_data["tenancy"]
        u = self.request.user
        target = Review.Target.PROPERTY if u.pk == tenancy.tenant_id else Review.Target.TENANT
        review = s.save(author=u, target=target)
        other = tenancy.landlord if target == Review.Target.PROPERTY else tenancy.tenant
        notify(other, K.REVIEW_RECEIVED, review_id=review.id, tenancy_id=tenancy.id, name=u.full_name,
               rating=review.rating)

    def perform_update(self, s):
        if s.instance.author_id != self.request.user.pk:
            raise PermissionDenied("শুধু লেখক review বদলাতে পারবেন।")
        s.save()

    @action(detail=True, methods=["post"])
    def reply(self, request, pk=None):
        review = self.get_object()
        if not ReviewSerializer(review, context={"request": request}).data["can_reply"]:
            raise PermissionDenied("শুধু অপর পক্ষ জবাব দিতে পারবেন।")
        s = ReplySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        review.reply = s.validated_data["reply"]
        review.save(update_fields=["reply", "updated_at"])
        notify(review.author, K.REVIEW_REPLY, review_id=review.id, tenancy_id=review.tenancy_id,
               name=request.user.full_name)
        return Response(ReviewSerializer(review, context={"request": request}).data)


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = NotificationSerializer

    def get_queryset(self):
        qs = Notification.objects.filter(user=self.request.user)
        if self.request.query_params.get("unread"):
            qs = qs.filter(read_at__isnull=True)
        return qs

    @action(detail=False, methods=["get"], url_path="unread-count")
    def unread_count(self, request):
        return Response({"count": Notification.objects.filter(user=request.user, read_at__isnull=True).count()})

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        n = self.get_object()
        if not n.read_at:
            n.read_at = timezone.now()
            n.save(update_fields=["read_at", "updated_at"])
        return Response(self.get_serializer(n).data)

    @action(detail=False, methods=["post"], url_path="read-all")
    def read_all(self, request):
        n = Notification.objects.filter(user=request.user, read_at__isnull=True).update(read_at=timezone.now())
        return Response({"marked": n})


class ReportViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = ReportSerializer

    def get_queryset(self):
        return Report.objects.filter(reporter=self.request.user)

    def perform_create(self, s):
        s.save(reporter=self.request.user)
