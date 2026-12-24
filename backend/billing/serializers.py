from django.utils import timezone
from rest_framework import serializers

from .models import Bill, Payment, RecurringCharge


class RecurringChargeSerializer(serializers.ModelSerializer):
    class Meta:
        model = RecurringCharge
        fields = ["id", "tenancy", "bill_type", "amount"]

    def validate_amount(self, v):
        if v <= 0:
            raise serializers.ValidationError("টাকার পরিমাণ শূন্যের বেশি হতে হবে।")
        return v


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ["id", "bill", "amount", "method", "transaction_id", "status", "paid_at", "confirmed_at", "created_at"]
        read_only_fields = ["bill", "status", "confirmed_at"]
        extra_kwargs = {"paid_at": {"required": False}}

    def validate_amount(self, v):
        if v <= 0:
            raise serializers.ValidationError("টাকার পরিমাণ শূন্যের বেশি হতে হবে।")
        return v

    def validate(self, attrs):
        bill = self.context["bill"]
        remaining = bill.amount - bill.confirmed_total()
        if attrs["amount"] > remaining:
            raise serializers.ValidationError({"amount": f"বাকি আছে {remaining} টাকা, এর বেশি দেওয়া যাবে না।"})
        if attrs.get("method") in (Payment.Method.BKASH, Payment.Method.NAGAD, Payment.Method.BANK) and not attrs.get(
            "transaction_id"
        ):
            raise serializers.ValidationError({"transaction_id": "ট্রানজেকশন আইডি দিন।"})
        attrs.setdefault("paid_at", timezone.now())
        return attrs


class BillSerializer(serializers.ModelSerializer):
    payments = PaymentSerializer(many=True, read_only=True)
    paid_amount = serializers.SerializerMethodField()
    tenant_name = serializers.CharField(source="tenancy.tenant.full_name", read_only=True)
    flat_label = serializers.SerializerMethodField()
    am_landlord = serializers.SerializerMethodField()

    class Meta:
        model = Bill
        fields = [
            "id", "tenancy", "tenant_name", "flat_label", "am_landlord", "bill_type", "month", "label", "amount",
            "due_date", "status", "meter_photo", "paid_amount", "payments", "created_at",
        ]
        read_only_fields = ["status"]
        extra_kwargs = {"due_date": {"required": False}}

    def get_paid_amount(self, obj):
        return str(obj.confirmed_total())

    def get_flat_label(self, obj):
        f = obj.tenancy.flat
        return f"{f.building.name} - {f.flat_no}"

    def get_am_landlord(self, obj):
        return obj.tenancy.flat.building.owner_id == self.context["request"].user.pk

    def validate_amount(self, v):
        if v <= 0:
            raise serializers.ValidationError("টাকার পরিমাণ শূন্যের বেশি হতে হবে।")
        return v

    def validate(self, attrs):
        if self.instance and "tenancy" in attrs and attrs["tenancy"] != self.instance.tenancy:
            raise serializers.ValidationError({"tenancy": "বিলটি অন্য ভাড়ায় সরানো যাবে না।"})
        if self.instance and "amount" in attrs and attrs["amount"] < self.instance.confirmed_total():
            raise serializers.ValidationError({"amount": "যত টাকা পরিশোধিত হয়েছে তার চেয়ে কম করা যাবে না।"})
        return attrs
