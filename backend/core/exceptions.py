from django.db import IntegrityError
from django.db.models import ProtectedError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    """Turn database rule violations into readable 400 responses."""
    response = exception_handler(exc, context)
    if response is not None:
        return response
    if isinstance(exc, ProtectedError):
        return Response(
            {"detail": "এটির সাথে অন্য তথ্য যুক্ত আছে, তাই মুছে ফেলা যাবে না।"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if isinstance(exc, IntegrityError):
        return Response(
            {"detail": "এই তথ্য নিয়ম ভাঙে বা আগে থেকেই আছে।"},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return None
