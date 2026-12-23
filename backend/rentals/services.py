"""The rental workflow (design §4), kept out of the views so it can be tested and reused."""
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from community.models import Notification
from community.services import notify
from properties.models import Listing

from .models import RentRequest, ReviewStatus, Tenancy, TenantDocument

K = Notification.Kind


@transaction.atomic
def accept_request(req: RentRequest) -> Tenancy:
    """Landlord confirms: a Tenancy is made and the post becomes “ভাড়া হয়ে গেছে”."""
    from billing.models import BillType, RecurringCharge

    req = RentRequest.objects.select_for_update().select_related("listing__flat__building").get(pk=req.pk)
    listing = Listing.objects.select_for_update().get(pk=req.listing_id)
    if req.status != RentRequest.Status.PENDING:
        raise ValidationError({"detail": "এই request এর সিদ্ধান্ত আগেই নেওয়া হয়েছে।"})
    if listing.status == Listing.Status.RENTED:
        raise ValidationError({"detail": "এই পোস্টের বাসা আগেই ভাড়া হয়ে গেছে।"})
    if listing.flat.tenancies.filter(is_active=True).exists():
        raise ValidationError({"detail": "ফ্ল্যাটে আগের ভাড়াটিয়ার Tenancy এখনো চলছে। আগে সেটি শেষ করুন।"})

    now = timezone.now()
    req.status = RentRequest.Status.ACCEPTED
    req.decided_at = now
    req.save(update_fields=["status", "decided_at", "updated_at"])

    start = req.move_in_date or max(listing.available_from, timezone.localdate())
    tenancy = Tenancy.objects.create(
        flat=listing.flat,
        tenant=req.tenant,
        request=req,
        monthly_rent=listing.rent,
        advance_paid=listing.advance,
        start_date=start,
    )
    RecurringCharge.objects.create(tenancy=tenancy, bill_type=BillType.RENT, amount=listing.rent)

    listing.status = Listing.Status.RENTED
    listing.save(update_fields=["status", "updated_at"])

    for other in listing.requests.filter(status=RentRequest.Status.PENDING).select_related("tenant"):
        other.status = RentRequest.Status.REJECTED
        other.decided_at = now
        other.save(update_fields=["status", "decided_at", "updated_at"])
        notify(other.tenant, K.REQUEST_REJECTED, listing_id=listing.id, title=listing.title)

    notify(req.tenant, K.REQUEST_ACCEPTED, listing_id=listing.id, title=listing.title, tenancy_id=tenancy.id)
    return tenancy


def reject_request(req: RentRequest):
    if req.status != RentRequest.Status.PENDING:
        raise ValidationError({"detail": "এই request এর সিদ্ধান্ত আগেই নেওয়া হয়েছে।"})
    req.status = RentRequest.Status.REJECTED
    req.decided_at = timezone.now()
    req.save(update_fields=["status", "decided_at", "updated_at"])
    notify(req.tenant, K.REQUEST_REJECTED, listing_id=req.listing_id, title=req.listing.title)


def withdraw_request(req: RentRequest):
    if req.status != RentRequest.Status.PENDING:
        raise ValidationError({"detail": "শুধু অপেক্ষমাণ request তুলে নেওয়া যায়।"})
    req.status = RentRequest.Status.WITHDRAWN
    req.decided_at = timezone.now()
    req.save(update_fields=["status", "decided_at", "updated_at"])
    notify(req.listing.landlord, K.REQUEST_WITHDRAWN, listing_id=req.listing_id, title=req.listing.title,
           name=req.tenant.full_name)


def maybe_start(tenancy: Tenancy):
    """Paperwork done (form approved and NID approved) → the tenancy becomes চলমান."""
    if tenancy.status != Tenancy.Status.DOCS_PENDING:
        return
    form = getattr(tenancy, "form", None)
    nid_ok = tenancy.documents.filter(kind=TenantDocument.Kind.NID_FRONT, status=ReviewStatus.APPROVED).exists()
    if form and form.status == ReviewStatus.APPROVED and nid_ok:
        tenancy.status = Tenancy.Status.ONGOING
        tenancy.save(update_fields=["status", "is_active", "updated_at"])


def give_notice(tenancy: Tenancy, by, end_date, leave_reason=""):
    if tenancy.status not in (Tenancy.Status.DOCS_PENDING, Tenancy.Status.ONGOING):
        raise ValidationError({"detail": "এই Tenancy তে এখন নোটিশ দেওয়া যাবে না।"})
    tenancy.status = Tenancy.Status.NOTICE_GIVEN
    tenancy.end_date = end_date
    if by.pk == tenancy.tenant_id and leave_reason:
        tenancy.leave_reason = leave_reason
    tenancy.save()
    other = tenancy.landlord if by.pk == tenancy.tenant_id else tenancy.tenant
    notify(other, K.NOTICE_GIVEN, tenancy_id=tenancy.id, name=by.full_name, end_date=str(end_date))


def end_tenancy(tenancy: Tenancy, by, end_date=None, leave_reason=""):
    if tenancy.status == Tenancy.Status.ENDED:
        raise ValidationError({"detail": "এই Tenancy আগেই শেষ হয়েছে।"})
    tenancy.status = Tenancy.Status.ENDED
    tenancy.end_date = end_date or tenancy.end_date or timezone.localdate()
    if by.pk == tenancy.tenant_id and leave_reason:
        tenancy.leave_reason = leave_reason
    tenancy.save()  # also clears is_active, freeing the flat for a new tenancy
    tenancy.recurring_charges.all().delete()
    other = tenancy.landlord if by.pk == tenancy.tenant_id else tenancy.tenant
    notify(other, K.TENANCY_ENDED, tenancy_id=tenancy.id, name=by.full_name)
