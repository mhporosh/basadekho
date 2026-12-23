import datetime
from decimal import Decimal

from django.db.models import Q
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from community.models import Notification
from community.services import notify
from core.dates import first_of_month
from rentals.models import Tenancy

from .models import Bill, Payment, RecurringCharge
from .serializers import BillSerializer, PaymentSerializer, RecurringChargeSerializer
from .services import due_date_for, generate_bills

K = Notification.Kind


def parse_month(value):
    """'2026-12' → date(2026, 12, 1)."""
    if not value:
        return first_of_month(timezone.localdate())
    try:
        y, m = value.split("-")[:2]
        return datetime.date(int(y), int(m), 1)
    except (ValueError, TypeError):
        raise ValidationError({"month": "মাস YYYY-MM আকারে দিন।"})


def landlord_tenancy(user, tenancy):
    if tenancy.flat.building.owner_id != user.pk:
        raise PermissionDenied("শুধু বাড়িওয়ালা এই কাজ করতে পারবেন।")
    if not tenancy.is_active:
        raise ValidationError({"tenancy": "এই Tenancy শেষ হয়ে গেছে।"})
    return tenancy


class RecurringChargeViewSet(viewsets.ModelViewSet):
    serializer_class = RecurringChargeSerializer
    filterset_fields = ["tenancy"]
    pagination_class = None

    def get_queryset(self):
        u = self.request.user
        return RecurringCharge.objects.filter(Q(tenancy__tenant=u) | Q(tenancy__flat__building__owner=u))

    def perform_create(self, s):
        landlord_tenancy(self.request.user, s.validated_data["tenancy"])
        s.save()

    def perform_update(self, s):
        landlord_tenancy(self.request.user, s.instance.tenancy)
        s.save(tenancy=s.instance.tenancy)

    def perform_destroy(self, obj):
        landlord_tenancy(self.request.user, obj.tenancy)
        obj.delete()


class BillViewSet(viewsets.ModelViewSet):
    """`?tenancy=`, `?month=YYYY-MM`, `?status=`, `?role=tenant|landlord`."""

    serializer_class = BillSerializer
    filterset_fields = ["tenancy", "status", "bill_type"]
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    ordering = ["-month", "bill_type"]

    def get_queryset(self):
        u = self.request.user
        qs = Bill.objects.select_related("tenancy__flat__building", "tenancy__tenant").prefetch_related("payments")
        role = self.request.query_params.get("role")
        if role == "tenant":
            qs = qs.filter(tenancy__tenant=u)
        elif role == "landlord":
            qs = qs.filter(tenancy__flat__building__owner=u)
        else:
            qs = qs.filter(Q(tenancy__tenant=u) | Q(tenancy__flat__building__owner=u))
        if self.request.query_params.get("month"):
            qs = qs.filter(month=parse_month(self.request.query_params["month"]))
        return qs

    def perform_create(self, s):
        tenancy = landlord_tenancy(self.request.user, s.validated_data["tenancy"])
        month = first_of_month(s.validated_data["month"])
        bill = s.save(month=month, due_date=s.validated_data.get("due_date") or due_date_for(month))
        notify(tenancy.tenant, K.BILL_CREATED, tenancy_id=tenancy.id, bill_id=bill.id,
               month=month.strftime("%Y-%m"), count=1, total=str(bill.amount))

    def perform_update(self, s):
        landlord_tenancy(self.request.user, s.instance.tenancy)
        bill = s.save()
        bill.refresh_status()

    def perform_destroy(self, bill):
        landlord_tenancy(self.request.user, bill.tenancy)
        if bill.payments.filter(status=Payment.Status.CONFIRMED).exists():
            raise ValidationError({"detail": "টাকা পরিশোধিত হয়েছে এমন বিল মোছা যাবে না।"})
        bill.delete()

    @action(detail=False, methods=["post"])
    def generate(self, request):
        """Make a month's bills now, for one tenancy or all of the landlord's running tenancies."""
        month = parse_month(request.data.get("month"))
        qs = Tenancy.objects.filter(flat__building__owner=request.user, is_active=True)
        if request.data.get("tenancy"):
            qs = qs.filter(pk=request.data["tenancy"])
        created = []
        for t in qs.select_related("tenant"):
            created += generate_bills(t, month)
        return Response(
            {"created": len(created), "bills": BillSerializer(created, many=True, context={"request": request}).data},
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Landlord's month at a glance: কে দিয়েছেন, কার বাকি।"""
        month = parse_month(request.query_params.get("month"))
        bills = (
            Bill.objects.filter(tenancy__flat__building__owner=request.user, month=month)
            .select_related("tenancy__tenant", "tenancy__flat__building")
            .prefetch_related("payments")
        )
        rows, totals = {}, {"billed": Decimal("0"), "paid": Decimal("0"), "pending_confirmation": 0}
        for b in bills:
            t = b.tenancy
            row = rows.setdefault(t.id, {
                "tenancy": t.id, "tenant_name": t.tenant.full_name, "tenant_phone": t.tenant.phone,
                "flat": f"{t.flat.building.name} - {t.flat.flat_no}", "billed": Decimal("0"), "paid": Decimal("0"),
                "pending_confirmation": 0, "bills": [],
            })
            paid = b.confirmed_total()
            pending = sum(1 for p in b.payments.all() if p.status == Payment.Status.PENDING)
            row["billed"] += b.amount
            row["paid"] += paid
            row["pending_confirmation"] += pending
            row["bills"].append({"id": b.id, "bill_type": b.bill_type, "amount": str(b.amount), "paid": str(paid),
                                 "status": b.status})
            totals["billed"] += b.amount
            totals["paid"] += paid
            totals["pending_confirmation"] += pending
        out = []
        for row in rows.values():
            row["due"] = str(row["billed"] - row["paid"])
            row["billed"], row["paid"] = str(row["billed"]), str(row["paid"])
            out.append(row)
        out.sort(key=lambda r: Decimal(r["due"]), reverse=True)
        return Response({
            "month": month.strftime("%Y-%m"),
            "rows": out,
            "totals": {"billed": str(totals["billed"]), "paid": str(totals["paid"]),
                       "due": str(totals["billed"] - totals["paid"]),
                       "pending_confirmation": totals["pending_confirmation"]},
        })

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        """Tenant reports a payment. It counts only after the landlord confirms (design §7)."""
        bill = self.get_object()
        if bill.tenancy.tenant_id != request.user.pk:
            raise PermissionDenied("শুধু ভাড়াটিয়া টাকা দেওয়ার কথা জানাতে পারবেন।")
        if bill.status == Bill.Status.PAID:
            raise ValidationError({"detail": "এই বিল পুরোপুরি পরিশোধিত।"})
        s = PaymentSerializer(data=request.data, context={"bill": bill, "request": request})
        s.is_valid(raise_exception=True)
        payment = s.save(bill=bill)
        notify(bill.tenancy.landlord, K.PAYMENT_SUBMITTED, bill_id=bill.id, payment_id=payment.id,
               tenancy_id=bill.tenancy_id, name=request.user.full_name, amount=str(payment.amount),
               bill_type=bill.bill_type)
        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class PaymentViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = PaymentSerializer
    filterset_fields = ["bill", "status"]

    def get_queryset(self):
        u = self.request.user
        return Payment.objects.select_related("bill__tenancy__flat__building", "bill__tenancy__tenant").filter(
            Q(bill__tenancy__tenant=u) | Q(bill__tenancy__flat__building__owner=u)
        )

    def _decide(self, request, new_status):
        p = self.get_object()
        bill = p.bill
        if bill.tenancy.flat.building.owner_id != request.user.pk:
            raise PermissionDenied("শুধু বাড়িওয়ালা টাকা পাওয়া নিশ্চিত করতে পারবেন।")
        if p.status != Payment.Status.PENDING:
            raise ValidationError({"detail": "এই পেমেন্টের সিদ্ধান্ত আগেই নেওয়া হয়েছে।"})
        p.status = new_status
        p.confirmed_at = timezone.now() if new_status == Payment.Status.CONFIRMED else None
        p.save(update_fields=["status", "confirmed_at", "updated_at"])
        bill.refresh_status()
        kind = K.PAYMENT_CONFIRMED if new_status == Payment.Status.CONFIRMED else K.PAYMENT_NOT_RECEIVED
        notify(bill.tenancy.tenant, kind, bill_id=bill.id, tenancy_id=bill.tenancy_id, amount=str(p.amount),
               bill_type=bill.bill_type)
        return Response(PaymentSerializer(p).data)

    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):
        return self._decide(request, Payment.Status.CONFIRMED)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self._decide(request, Payment.Status.NOT_RECEIVED)
