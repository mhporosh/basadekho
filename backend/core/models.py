from django.db import models


class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, verbose_name="তৈরির সময়")
    updated_at = models.DateTimeField(auto_now=True, verbose_name="শেষ পরিবর্তন")

    class Meta:
        abstract = True
