from django.conf import settings
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from . import otp
from .throttles import PhoneRateThrottle
from .serializers import (
    MeSerializer,
    OtpVerifySerializer,
    PasswordChangeSerializer,
    PhoneTokenSerializer,
    RegisterSerializer,
)


def tokens_for(user):
    refresh = RefreshToken.for_user(user)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_scope = "login"

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {**tokens_for(user), "user": MeSerializer(user, context={"request": request}).data},
            status=status.HTTP_201_CREATED,
        )


class LoginView(TokenObtainPairView):
    serializer_class = PhoneTokenSerializer
    throttle_scope = "login"
    throttle_classes = [ScopedRateThrottle, PhoneRateThrottle]


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = MeSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_object(self):
        return self.request.user


class PasswordChangeView(APIView):
    def post(self, request):
        s = PasswordChangeSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        request.user.set_password(s.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        return Response({"detail": "পাসওয়ার্ড বদলানো হয়েছে।"})


class OtpRequestView(APIView):
    throttle_scope = "otp"

    def post(self, request):
        if request.user.phone_verified:
            return Response({"detail": "ফোন নম্বর আগেই যাচাই করা হয়েছে।"})
        code = otp.issue(request.user)
        body = {"detail": "যাচাই কোড SMS এ পাঠানো হয়েছে।"}
        if settings.OTP_DEBUG_ECHO:
            body["debug_code"] = code  # development only, see settings.OTP_DEBUG_ECHO
        return Response(body)


class OtpVerifyView(APIView):
    def post(self, request):
        s = OtpVerifySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        if not otp.check(request.user, s.validated_data["code"]):
            return Response({"code": ["কোড ভুল বা মেয়াদ শেষ।"]}, status=status.HTTP_400_BAD_REQUEST)
        request.user.phone_verified_at = timezone.now()
        request.user.save(update_fields=["phone_verified_at"])
        return Response(MeSerializer(request.user, context={"request": request}).data)
