import django_filters
from django.db.models import Q

from .models import Area, Listing


class ListingFilter(django_filters.FilterSet):
    area = django_filters.NumberFilter(method="filter_area")
    min_rent = django_filters.NumberFilter(field_name="rent", lookup_expr="gte")
    max_rent = django_filters.NumberFilter(field_name="rent", lookup_expr="lte")
    bedrooms = django_filters.NumberFilter(field_name="flat__bedrooms", lookup_expr="gte")
    bathrooms = django_filters.NumberFilter(field_name="flat__bathrooms", lookup_expr="gte")
    min_size = django_filters.NumberFilter(field_name="flat__size_sqft", lookup_expr="gte")
    tenant_type = django_filters.CharFilter(method="filter_tenant_type")
    available_by = django_filters.DateFilter(field_name="available_from", lookup_expr="lte")
    gas_type = django_filters.CharFilter(field_name="flat__gas_type")
    has_lift = django_filters.BooleanFilter(field_name="flat__building__has_lift")
    has_guard = django_filters.BooleanFilter(field_name="flat__building__has_guard")
    has_generator = django_filters.BooleanFilter(field_name="flat__building__has_generator")
    has_parking = django_filters.BooleanFilter(field_name="flat__building__has_parking")
    q = django_filters.CharFilter(method="filter_text")

    class Meta:
        model = Listing
        fields = []

    def filter_area(self, qs, name, value):
        return qs.filter(flat__building__area_id__in=Area.descendant_ids(int(value)))

    def filter_tenant_type(self, qs, name, value):
        # A family searching should also see posts open to anyone.
        if value and value != Listing.TenantType.ANY:
            return qs.filter(tenant_type__in=[value, Listing.TenantType.ANY])
        return qs

    def filter_text(self, qs, name, value):
        return qs.filter(
            Q(title__icontains=value)
            | Q(description__icontains=value)
            | Q(flat__building__address__icontains=value)
            | Q(flat__building__area__name_bn__icontains=value)
            | Q(flat__building__area__name_en__icontains=value)
        )
