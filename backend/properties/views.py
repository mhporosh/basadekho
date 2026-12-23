from django.db.models import Avg, Count, Exists, FloatField, IntegerField, OuterRef, Q, Subquery, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from core.permissions import IsLandlord

from .filters import ListingFilter
from .models import Area, Building, Flat, Listing, ListingImage, SavedListing
from .serializers import (
    AreaSerializer,
    BuildingSerializer,
    FlatSerializer,
    ListingDetailSerializer,
    ListingImageSerializer,
    ListingListSerializer,
    ListingWriteSerializer,
)


class AreaViewSet(viewsets.ReadOnlyModelViewSet):
    """বিভাগ → জেলা → থানা → এলাকা. `?parent=<id>` for children, no parent for divisions."""

    serializer_class = AreaSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None

    def get_queryset(self):
        qs = Area.objects.annotate(child_count=Count("children"))
        p = self.request.query_params
        if self.action == "list":
            if p.get("q"):
                qs = qs.filter(Q(name_bn__icontains=p["q"]) | Q(name_en__icontains=p["q"]))[:30]
            elif p.get("parent"):
                qs = qs.filter(parent_id=p["parent"])
            else:
                qs = qs.filter(parent__isnull=True)
        return qs


class BuildingViewSet(viewsets.ModelViewSet):
    serializer_class = BuildingSerializer
    permission_classes = [IsLandlord]
    pagination_class = None

    def get_queryset(self):
        return Building.objects.filter(owner=self.request.user).select_related("area").prefetch_related("flats")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class FlatViewSet(viewsets.ModelViewSet):
    serializer_class = FlatSerializer
    permission_classes = [IsLandlord]
    pagination_class = None
    filterset_fields = ["building"]

    def get_queryset(self):
        return Flat.objects.filter(building__owner=self.request.user).select_related("building")


def listing_queryset(user):
    from community.models import Review

    reviews = (
        Review.objects.filter(tenancy__flat=OuterRef("flat"), target=Review.Target.PROPERTY, is_hidden=False)
        .order_by()
        .values("tenancy__flat")
    )
    return (
        Listing.objects.select_related("flat__building__area", "flat__building__owner")
        .prefetch_related("images")
        .annotate(
            avg_rating=Subquery(reviews.annotate(a=Avg("rating")).values("a"), output_field=FloatField()),
            review_count=Coalesce(
                Subquery(reviews.annotate(c=Count("id")).values("c"), output_field=IntegerField()), Value(0)
            ),
            is_saved=(
                Exists(SavedListing.objects.filter(user=user, listing=OuterRef("pk")))
                if user.is_authenticated
                else Value(False)
            ),
        )
    )


class ListingViewSet(viewsets.ModelViewSet):
    """টু-লেট পোস্ট। Search shows only live posts; `?mine=1` gives a landlord's own posts.

    Searching and reading a post need no login (it is the landing page). The
    landlord's details, chat, requests and saving do: see ListingDetailSerializer.
    """

    filterset_class = ListingFilter
    ordering_fields = ["rent", "created_at", "available_from"]
    ordering = ["-created_at"]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy", "images"):
            return [IsLandlord()]
        if self.action in ("list", "retrieve") and not self.request.query_params.get("mine"):
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = listing_queryset(user)
        if not user.is_authenticated:
            if self.action == "list":
                return qs.filter(status=Listing.Status.ACTIVE)
            return qs.filter(status__in=[Listing.Status.ACTIVE, Listing.Status.RENTED])
        mine = Q(flat__building__owner=user)
        if self.action == "list":
            if self.request.query_params.get("mine"):
                return qs.filter(mine)
            return qs.filter(status=Listing.Status.ACTIVE)
        if self.action == "saved":
            return qs.filter(saved_by__user=user).order_by("-saved_by__created_at")
        if self.action in ("update", "partial_update", "destroy", "images"):
            return qs.filter(mine)
        return qs.filter(mine | Q(status__in=[Listing.Status.ACTIVE, Listing.Status.RENTED]))

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return ListingWriteSerializer
        if self.action == "retrieve":
            return ListingDetailSerializer
        return ListingListSerializer

    def _detail(self, listing_id, code=status.HTTP_200_OK):
        obj = listing_queryset(self.request.user).get(pk=listing_id)
        return Response(ListingDetailSerializer(obj, context=self.get_serializer_context()).data, status=code)

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        listing = s.save()
        return self._detail(listing.pk, status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        super().update(request, *args, **kwargs)
        return self._detail(self.get_object().pk)

    @action(detail=False, methods=["get"])
    def saved(self, request):
        page = self.paginate_queryset(self.filter_queryset(self.get_queryset()))
        return self.get_paginated_response(ListingListSerializer(page, many=True, context=self.get_serializer_context()).data)

    @action(detail=True, methods=["post", "delete"], url_path="save")
    def toggle_save(self, request, pk=None):
        listing = self.get_object()
        if request.method == "POST":
            SavedListing.objects.get_or_create(user=request.user, listing=listing)
            return Response({"is_saved": True})
        SavedListing.objects.filter(user=request.user, listing=listing).delete()
        return Response({"is_saved": False})

    @action(detail=True, methods=["post"])
    def images(self, request, pk=None):
        """Upload one or more photos: `image` (repeatable) and matching `caption`."""
        listing = self.get_object()
        files = request.FILES.getlist("image")
        captions = request.data.getlist("caption") if hasattr(request.data, "getlist") else []
        if not files:
            return Response({"image": ["ছবি দিন।"]}, status=status.HTTP_400_BAD_REQUEST)
        start = listing.images.count()
        created = []
        for i, f in enumerate(files):
            s = ListingImageSerializer(
                data={"image": f, "caption": captions[i] if i < len(captions) else "", "sort_order": start + i}
            )
            s.is_valid(raise_exception=True)
            created.append(s.save(listing=listing))
        return Response(
            ListingImageSerializer(created, many=True, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class ListingImageViewSet(mixins.UpdateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """Edit the caption / order of a photo, or remove it."""

    serializer_class = ListingImageSerializer
    permission_classes = [IsLandlord]

    def get_queryset(self):
        return ListingImage.objects.filter(listing__flat__building__owner=self.request.user)

    def perform_update(self, serializer):
        if "image" in self.request.data:
            raise PermissionDenied("ছবি বদলাতে নতুন ছবি আপলোড করুন।")
        serializer.save()
