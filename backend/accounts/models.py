from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models

from core.phone import normalize_phone, validate_bd_phone
from core.uploads import user_photo


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, phone, password, **extra):
        if not phone:
            raise ValueError("Phone is required")
        user = self.model(phone=normalize_phone(phone), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, phone, password=None, **extra):
        extra.setdefault("is_staff", False)
        extra.setdefault("is_superuser", False)
        return self._create_user(phone, password, **extra)

    def create_superuser(self, phone, password=None, **extra):
        extra.setdefault("is_staff", True)
        extra.setdefault("is_superuser", True)
        return self._create_user(phone, password, **extra)

    def get_by_natural_key(self, phone):
        return self.get(phone=normalize_phone(phone))


class User(AbstractUser):
    """বাড়িওয়ালা ও ভাড়াটিয়া। একজন দুটোই হতে পারেন।"""

    class Language(models.TextChoices):
        BANGLA = "bn", "বাংলা"
        ENGLISH = "en", "ইংরেজি"

    username = None
    first_name = None
    last_name = None

    phone = models.CharField("ফোন", max_length=20, unique=True, validators=[validate_bd_phone])
    full_name = models.CharField("নাম", max_length=150)
    photo = models.ImageField("ছবি", upload_to=user_photo, blank=True)
    is_landlord = models.BooleanField("বাড়িওয়ালা", default=False)
    is_tenant = models.BooleanField("ভাড়াটিয়া", default=True)
    phone_verified_at = models.DateTimeField("ফোন যাচাই", null=True, blank=True)
    language = models.CharField("ভাষা", max_length=5, choices=Language.choices, default=Language.BANGLA)
    updated_at = models.DateTimeField(auto_now=True, verbose_name="শেষ পরিবর্তন")

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS = ["full_name"]

    objects = UserManager()

    class Meta:
        verbose_name = "ব্যবহারকারী"
        verbose_name_plural = "ব্যবহারকারী"

    def save(self, *args, **kwargs):
        self.phone = normalize_phone(self.phone)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.full_name} ({self.phone})"

    @property
    def phone_verified(self):
        return self.phone_verified_at is not None
