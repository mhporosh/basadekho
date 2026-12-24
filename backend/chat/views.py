from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from properties.models import Listing

from .models import Conversation
from .serializers import ConversationSerializer, MessageSerializer
from .services import conversations_for, mark_read, send_message


class ConversationViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = ConversationSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        return (
            conversations_for(user)
            .select_related("listing__flat__building__owner", "tenant")
            .annotate(unread_count=Count("messages", filter=Q(messages__read_at__isnull=True) & ~Q(messages__sender=user)))
            .order_by("-updated_at")
        )

    def create(self, request):
        """Start (or reopen) a chat about a listing. Only the would-be tenant starts it."""
        listing = get_object_or_404(
            Listing.objects.select_related("flat__building"), pk=request.data.get("listing")
        )
        if listing.flat.building.owner_id == request.user.pk:
            return Response({"detail": "নিজের পোস্টে চ্যাট শুরু করা যায় না।"}, status=status.HTTP_400_BAD_REQUEST)
        conv = Conversation.objects.filter(listing=listing, tenant=request.user).first()
        if conv is None:
            if listing.status != Listing.Status.ACTIVE:
                return Response({"detail": "এই পোস্টটি এখন চালু নেই।"}, status=status.HTTP_400_BAD_REQUEST)
            conv = Conversation.objects.create(listing=listing, tenant=request.user)
        conv = self.get_queryset().get(pk=conv.pk)
        return Response(self.get_serializer(conv).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["get", "post"])
    def messages(self, request, pk=None):
        conv = self.get_object()
        if request.method == "POST":
            s = MessageSerializer(data=request.data)
            s.is_valid(raise_exception=True)
            msg = send_message(conv, request.user, s.validated_data.get("body", ""), s.validated_data.get("image"), request)
            return Response(MessageSerializer(msg, context={"request": request}).data, status=status.HTTP_201_CREATED)
        qs = conv.messages.order_by("-id")
        before = request.query_params.get("before")
        if before:
            qs = qs.filter(id__lt=before)
        msgs = list(qs[:50])[::-1]
        return Response(
            {"results": MessageSerializer(msgs, many=True, context={"request": request}).data, "has_more": qs.count() > 50}
        )

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        return Response({"marked": mark_read(self.get_object(), request.user)})
