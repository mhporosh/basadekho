import os
import uuid
from urllib.request import urlopen

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage, Storage
from django.utils.deconstruct import deconstructible


def cloudinary_enabled():
    return bool(os.environ.get("CLOUDINARY_URL"))


def private_storage():
    """Storage for NID and other tenant papers: files have no public URL.

    With CLOUDINARY_URL set (production) they go to Cloudinary as "authenticated"
    files; otherwise to PRIVATE_MEDIA_ROOT, outside MEDIA_ROOT. Either way they
    are only ever streamed through a permission-checked view.
    """
    if cloudinary_enabled():
        return CloudinaryStorage(private=True)
    return FileSystemStorage(location=settings.PRIVATE_MEDIA_ROOT, base_url=None)


@deconstructible
class CloudinaryStorage(Storage):
    """Django storage on Cloudinary (reads CLOUDINARY_URL from the environment).

    Public files are the site's photos: uploaded as images and served straight
    from Cloudinary's CDN, resized to the browser's best format. Private files
    are uploaded as raw "authenticated" files: they cannot be opened without a
    signed URL, which only the server makes, so they never reach a browser
    except through our own permission check.

    The stored name keeps the extension (users/ab12.jpg). Names come from
    UUIDUploadTo, so they never collide and no existence check is needed.
    """

    def __init__(self, private=False):
        self.private = private
        self.resource_type = "raw" if private else "image"
        self.delivery_type = "authenticated" if private else "upload"

    def _public_id(self, name):
        name = name.replace("\\", "/")
        # Raw files keep the extension in their id; images get it back as the format.
        return name if self.private else os.path.splitext(name)[0]

    def _cdn_url(self, name):
        import cloudinary.utils

        if self.private:
            url, _ = cloudinary.utils.cloudinary_url(
                self._public_id(name), resource_type="raw", type="authenticated", sign_url=True, secure=True
            )
        else:
            ext = os.path.splitext(name)[1].lstrip(".").lower() or None
            url, _ = cloudinary.utils.cloudinary_url(
                self._public_id(name), format=ext, fetch_format="auto", quality="auto", secure=True
            )
        return url

    def _save(self, name, content):
        import cloudinary.uploader

        content.seek(0)
        cloudinary.uploader.upload(
            content,
            public_id=self._public_id(name),
            resource_type=self.resource_type,
            type=self.delivery_type,
            overwrite=False,
        )
        return name.replace("\\", "/")

    def _open(self, name, mode="rb"):
        with urlopen(self._cdn_url(name), timeout=30) as resp:  # noqa: S310 (our own Cloudinary URL)
            return ContentFile(resp.read(), name=name)

    def delete(self, name):
        import cloudinary.uploader

        if name:
            cloudinary.uploader.destroy(
                self._public_id(name), resource_type=self.resource_type, type=self.delivery_type, invalidate=True
            )

    def exists(self, name):
        import cloudinary.api

        try:
            cloudinary.api.resource(self._public_id(name), resource_type=self.resource_type, type=self.delivery_type)
            return True
        except cloudinary.api.NotFound:
            return False

    def get_available_name(self, name, max_length=None):
        # UUID names (see UUIDUploadTo) are unique already; skip the API call per upload.
        return name.replace("\\", "/")

    def url(self, name):
        if self.private:
            raise ValueError("Private files have no public URL.")
        return self._cdn_url(name)

    def size(self, name):
        with urlopen(self._cdn_url(name), timeout=30) as resp:  # noqa: S310
            return int(resp.headers.get("Content-Length") or len(resp.read()))


@deconstructible
class UUIDUploadTo:
    """Random file names, so uploaded names never leak or collide."""

    def __init__(self, folder):
        self.folder = folder

    def __call__(self, instance, filename):
        ext = os.path.splitext(filename)[1].lower()[:10]
        return f"{self.folder}/{uuid.uuid4().hex}{ext}"

    def __eq__(self, other):
        return isinstance(other, UUIDUploadTo) and other.folder == self.folder
