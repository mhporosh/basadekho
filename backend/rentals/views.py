import mimetypes

from django.db.models import Q
from django.http import FileResponse
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from community.models import Notification, Review
from community.services import notify
from core.permissions import IsTenant

from . import services
from .models import RentRequest, ReviewStatus, Tenancy, TenantDocument
from .serializers import (
    EndSerializer,
    NoticeSerializer,
    RentRequestSerializer,
    TenancySerializer,
    TenantDocumentSerializer,
    TenantFormSerializer,
)

K = Notification.Kind


def require_landlord(obj_landlord_id, user):
    if obj_landlord_id != user.pk:
        raise PermissionDenied("শুধু বাড়িওয়ালা এই কাজ করতে পারবেন।")


def require_tenant(obj_tenant_id, user):
    if obj_tenant_id != user.pk:
        raise PermissionDenied("শুধু ভাড়াটিয়া এই কাজ করতে পারবেন।")


class RentRequestViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                         viewsets.GenericViewSet):
    """`?role=tenant` (sent) or `?role=landlord` (received); `?status=pending`; `?listing=<id>`."""

    serializer_class = RentRequestSerializer
    filterset_fields = ["status", "listing"]

    def get_permissions(self):
        if self.action == "create":
            return [IsTenant()]
        return super().get_permissions()

    def get_queryset(self):
        user = self.request.user
        qs = RentRequest.objects.select_related("listing__flat__building__owner", "tenant", "tenancy")
        role = self.request.query_params.get("role")
        if role == "tenant":
            return qs.filter(tenant=user)
        if role == "landlord":
            return qs.filter(listing__flat__building__owner=user)
        return qs.filter(Q(tenant=user) | Q(listing__flat__building__owner=user))

    def perform_create(self, serializer):
        req = serializer.save(tenant=self.request.user)
        notify(req.listing.landlord, K.REQUEST_RECEIVED, listing_id=req.listing_id, title=req.listing.title,
               name=req.tenant.full_name, request_id=req.id)

    @action(detail=True, methods=["post"])
    def accept(self, request, pk=None):
        req = self.get_object()
        require_landlord(req.listing.flat.building.owner_id, request.user)
        tenancy = services.accept_request(req)
        return Response(TenancySerializer(tenancy, context={"request": request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        req = self.get_object()
        require_landlord(req.listing.flat.building.owner_id, request.user)
        services.reject_request(req)
        return Response(self.get_serializer(req).data)

    @action(detail=True, methods=["post"])
    def withdraw(self, request, pk=None):
        req = self.get_object()
        require_tenant(req.tenant_id, request.user)
        services.withdraw_request(req)
        return Response(self.get_serializer(req).data)

    @action(detail=True, methods=["get"], url_path="tenant-reviews")
    def tenant_reviews(self, request, pk=None):
        """ভাড়াটিয়া সম্পর্কে আগের বাড়িওয়ালাদের review: only the landlord who got this request sees them."""
        req = self.get_object()
        require_landlord(req.listing.flat.building.owner_id, request.user)
        from community.serializers import ReviewSerializer

        qs = Review.objects.filter(
            tenancy__tenant=req.tenant, target=Review.Target.TENANT, is_hidden=False
        ).select_related("author", "tenancy__flat__building")
        return Response(ReviewSerializer(qs, many=True, context={"request": request}).data)


class TenancyViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = TenancySerializer
    filterset_fields = ["status", "flat"]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        user = self.request.user
        qs = Tenancy.objects.select_related("flat__building__owner", "tenant", "form").prefetch_related(
            "documents", "reviews"
        )
        role = self.request.query_params.get("role")
        if role == "tenant":
            return qs.filter(tenant=user)
        if role == "landlord":
            return qs.filter(flat__building__owner=user)
        return qs.filter(Q(tenant=user) | Q(flat__building__owner=user))

    def _ok(self, tenancy):
        tenancy.refresh_from_db()
        return Response(self.get_serializer(self.get_queryset().get(pk=tenancy.pk)).data)

    @action(detail=True, methods=["post"])
    def notice(self, request, pk=None):
        t = self.get_object()
        s = NoticeSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        services.give_notice(t, request.user, s.validated_data["end_date"], s.validated_data.get("leave_reason", ""))
        return self._ok(t)

    @action(detail=True, methods=["post"])
    def end(self, request, pk=None):
        t = self.get_object()
        s = EndSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        services.end_tenancy(t, request.user, s.validated_data.get("end_date"), s.validated_data.get("leave_reason", ""))
        return self._ok(t)

    @action(detail=True, methods=["post"])
    def start(self, request, pk=None):
        """Landlord marks the tenancy চলমান without waiting for every paper."""
        t = self.get_object()
        require_landlord(t.landlord_id, request.user)
        if t.status != Tenancy.Status.DOCS_PENDING:
            raise ValidationError({"detail": "Tenancy আগেই চালু হয়েছে।"})
        t.status = Tenancy.Status.ONGOING
        t.save()
        return self._ok(t)

    # --- থানার ফরম -------------------------------------------------------------
    @action(detail=True, methods=["get", "put"])
    def form(self, request, pk=None):
        t = self.get_object()
        form = getattr(t, "form", None)
        if request.method == "GET":
            if not form:
                return Response(None)
            return Response(TenantFormSerializer(form).data)
        require_tenant(t.tenant_id, request.user)
        if form and form.status == ReviewStatus.APPROVED:
            raise ValidationError({"detail": "ফরম অনুমোদিত হয়ে গেছে, এখন আর বদলানো যাবে না।"})
        s = TenantFormSerializer(form, data=request.data)
        s.is_valid(raise_exception=True)
        form = s.save_for(t)
        notify(t.landlord, K.FORM_SUBMITTED, tenancy_id=t.id, name=t.tenant.full_name)
        return Response(TenantFormSerializer(form).data)

    def _review_form(self, request, new_status):
        t = self.get_object()
        require_landlord(t.landlord_id, request.user)
        form = getattr(t, "form", None)
        if not form:
            raise ValidationError({"detail": "ভাড়াটিয়া এখনো ফরম জমা দেননি।"})
        form.status = new_status
        form.approved_at = timezone.now() if new_status == ReviewStatus.APPROVED else None
        form.save(update_fields=["status", "approved_at", "updated_at"])
        kind = K.FORM_APPROVED if new_status == ReviewStatus.APPROVED else K.FORM_RESUBMIT
        notify(t.tenant, kind, tenancy_id=t.id, note=request.data.get("note", ""))
        services.maybe_start(t)
        return Response(TenantFormSerializer(form).data)

    @action(detail=True, methods=["post"], url_path="form/approve")
    def form_approve(self, request, pk=None):
        return self._review_form(request, ReviewStatus.APPROVED)

    @action(detail=True, methods=["post"], url_path="form/resubmit")
    def form_resubmit(self, request, pk=None):
        return self._review_form(request, ReviewStatus.RESUBMIT)

    # --- কাগজপত্র --------------------------------------------------------------
    @action(detail=True, methods=["get", "post"])
    def documents(self, request, pk=None):
        t = self.get_object()
        if request.method == "GET":
            return Response(TenantDocumentSerializer(t.documents.all(), many=True).data)
        require_tenant(t.tenant_id, request.user)
        s = TenantDocumentSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        kind = s.validated_data["kind"]
        if t.documents.filter(kind=kind, status=ReviewStatus.APPROVED).exists():
            raise ValidationError({"kind": "এই কাগজটি আগেই অনুমোদিত হয়েছে।"})
        # A new copy replaces the one waiting for review or sent back.
        for old in t.documents.filter(kind=kind):
            old.file.delete(save=False)
            old.delete()
        doc = s.save(tenancy=t)
        notify(t.landlord, K.DOCUMENT_SUBMITTED, tenancy_id=t.id, name=t.tenant.full_name, doc_kind=kind)
        return Response(TenantDocumentSerializer(doc).data, status=status.HTTP_201_CREATED)


class TenantDocumentViewSet(mixins.RetrieveModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    serializer_class = TenantDocumentSerializer

    def get_queryset(self):
        user = self.request.user
        return TenantDocument.objects.select_related("tenancy__flat__building").filter(
            Q(tenancy__tenant=user) | Q(tenancy__flat__building__owner=user)
        )

    def perform_destroy(self, doc):
        require_tenant(doc.tenancy.tenant_id, self.request.user)
        if doc.status == ReviewStatus.APPROVED:
            raise ValidationError({"detail": "অনুমোদিত কাগজ মোছা যাবে না।"})
        doc.file.delete(save=False)
        doc.delete()

    @action(detail=True, methods=["get"])
    def file(self, request, pk=None):
        """Streams the private file: only the tenant and that flat's landlord get here."""
        doc = self.get_object()
        if not doc.file:
            raise ValidationError({"detail": "এই কাগজের hard copy দেওয়া হয়েছে, ফাইল নেই।"})
        ctype = mimetypes.guess_type(doc.file.name)[0] or "application/octet-stream"
        resp = FileResponse(doc.file.open("rb"), content_type=ctype)
        resp["Content-Disposition"] = f'inline; filename="{doc.kind}{doc.file.name[doc.file.name.rfind("."):]}"'
        resp["Cache-Control"] = "private, no-store"
        resp["X-Content-Type-Options"] = "nosniff"
        return resp

    def _review(self, request, new_status):
        doc = self.get_object()
        require_landlord(doc.tenancy.landlord_id, request.user)
        doc.status = new_status
        doc.note = (request.data.get("note") or "")[:300]
        doc.approved_at = timezone.now() if new_status == ReviewStatus.APPROVED else None
        doc.save(update_fields=["status", "note", "approved_at", "updated_at"])
        kind = K.DOCUMENT_APPROVED if new_status == ReviewStatus.APPROVED else K.DOCUMENT_RESUBMIT
        notify(doc.tenancy.tenant, kind, tenancy_id=doc.tenancy_id, doc_kind=doc.kind, note=doc.note)
        services.maybe_start(doc.tenancy)
        return Response(self.get_serializer(doc).data)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._review(request, ReviewStatus.APPROVED)

    @action(detail=True, methods=["post"])
    def resubmit(self, request, pk=None):
        return self._review(request, ReviewStatus.RESUBMIT)
