from django.contrib.auth import password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from core.phone import normalize_phone, validate_bd_phone

from .models import User


class PublicUserSerializer(serializers.ModelSerializer):
    """What other logged-in users may see. Phone is shared so people can call."""

    phone_verified = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = ["id", "full_name", "phone", "photo", "is_landlord", "is_tenant", "phone_verified"]
        read_only_fields = fields


class MeSerializer(serializers.ModelSerializer):
    phone_verified = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id", "phone", "full_name", "photo", "is_landlord", "is_tenant",
            "phone_verified", "phone_verified_at", "language", "is_staff", "date_joined",
        ]
        read_only_fields = ["id", "phone", "phone_verified", "phone_verified_at", "is_staff", "date_joined"]

    def validate(self, attrs):
        landlord = attrs.get("is_landlord", self.instance.is_landlord if self.instance else False)
        tenant = attrs.get("is_tenant", self.instance.is_tenant if self.instance else True)
        if not (landlord or tenant):
            raise serializers.ValidationError("বাড়িওয়ালা বা ভাড়াটিয়া, অন্তত একটি বেছে নিন।")
        return attrs


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8, style={"input_type": "password"})

    class Meta:
        model = User
        fields = ["phone", "full_name", "password", "is_landlord", "is_tenant", "language"]

    def validate_phone(self, value):
        validate_bd_phone(value)
        value = normalize_phone(value)
        if User.objects.filter(phone=value).exists():
            raise serializers.ValidationError("এই নম্বর দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে।")
        return value

    def validate(self, attrs):
        if not (attrs.get("is_landlord") or attrs.get("is_tenant", True)):
            raise serializers.ValidationError("বাড়িওয়ালা বা ভাড়াটিয়া, অন্তত একটি বেছে নিন।")
        password_validation.validate_password(attrs["password"], User(phone=attrs["phone"], full_name=attrs.get("full_name", "")))
        return attrs

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class PhoneTokenSerializer(TokenObtainPairSerializer):
    default_error_messages = {"no_active_account": "ফোন নম্বর বা পাসওয়ার্ড ভুল।"}

    def validate(self, attrs):
        attrs[self.username_field] = normalize_phone(attrs.get(self.username_field))
        data = super().validate(attrs)
        data["user"] = MeSerializer(self.user, context=self.context).data
        return data


class PasswordChangeSerializer(serializers.Serializer):
    old_password = serializers.CharField()
    new_password = serializers.CharField(min_length=8)

    def validate_old_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("পুরনো পাসওয়ার্ড মেলেনি।")
        return value

    def validate_new_password(self, value):
        password_validation.validate_password(value, self.context["request"].user)
        return value


class PasswordResetSerializer(serializers.Serializer):
    phone = serializers.CharField()
    new_password = serializers.CharField(min_length=8)

    def validate_phone(self, value):
        # Staff can open /admin and everyone's data, so their password is never reset from here.
        self.user = User.objects.filter(phone=normalize_phone(value), is_active=True, is_staff=False, is_superuser=False).first()
        if not self.user:
            raise serializers.ValidationError("এই নম্বরে কোনো অ্যাকাউন্ট পাওয়া যায়নি।")
        return value

    def validate(self, attrs):
        try:
            password_validation.validate_password(attrs["new_password"], self.user)
        except DjangoValidationError as e:
            raise serializers.ValidationError({"new_password": e.messages})
        return attrs


class OtpVerifySerializer(serializers.Serializer):
    code = serializers.CharField(max_length=6)
