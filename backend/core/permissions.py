from rest_framework.permissions import BasePermission


class IsLandlord(BasePermission):
    message = "শুধু বাড়িওয়ালা এই কাজ করতে পারবেন। Profile এ বাড়িওয়ালা চালু করুন।"

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_landlord)


class IsTenant(BasePermission):
    message = "শুধু ভাড়াটিয়া এই কাজ করতে পারবেন। Profile এ ভাড়াটিয়া চালু করুন।"

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_tenant)
