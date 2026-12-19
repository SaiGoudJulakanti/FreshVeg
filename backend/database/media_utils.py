"""Shared validated image upload helper for FreshVeg products and categories."""

import uuid
from pathlib import Path
from django.conf import settings
from PIL import Image

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def save_uploaded_image(uploaded_file, subdir: str = "products") -> str:
    """Validate an uploaded image with Pillow and save it under MEDIA_ROOT/<subdir>/."""
    ext = Path(uploaded_file.name).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise ValueError("Only JPG, PNG, and WEBP image uploads are supported.")

    try:
        img = Image.open(uploaded_file)
        img.verify()
    except Exception as exc:
        raise ValueError("Uploaded file is not a valid image.") from exc

    uploaded_file.seek(0)
    upload_dir = Path(settings.MEDIA_ROOT) / subdir
    upload_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{ext}"
    dest = upload_dir / filename
    with open(dest, "wb+") as fh:
        for chunk in uploaded_file.chunks():
            fh.write(chunk)
    return f"/media/{subdir}/{filename}"
