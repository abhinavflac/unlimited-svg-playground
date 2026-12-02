"""Strict server-side raster image validation and metadata stripping."""

from __future__ import annotations

import io
from dataclasses import dataclass

from PIL import Image, ImageOps

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MIN_DIMENSION = 16
MAX_DIMENSION = 8192
MAX_PIXELS = 36_000_000  # decompression bomb guard

ALLOWED_FORMATS = {"PNG", "JPEG", "WEBP"}

Image.MAX_IMAGE_PIXELS = MAX_PIXELS


class ImageValidationError(ValueError):
    """Raised when an uploaded image fails security or format validation."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class CleanImagePayload:
    clean_bytes: bytes
    format: str
    mime_type: str
    width: int
    height: int
    original_byte_size: int


def sniff_image_signature(data: bytes) -> tuple[str, str]:
    """Verify actual magic bytes; never trust client filename or MIME header."""
    if len(data) < 12:
        raise ImageValidationError("Uploaded file is empty or too small to be a valid image.")
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG", "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "JPEG", "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP", "image/webp"
    raise ImageValidationError("Unsupported file format. Upload a valid PNG, JPEG, or WebP image.", status_code=415)


def validate_and_clean_image(raw_bytes: bytes) -> CleanImagePayload:
    """Validate uploaded bytes and re-encode as clean metadata-free PNG/RGB(A)."""
    if not raw_bytes:
        raise ImageValidationError("No image data received.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise ImageValidationError("Image exceeds the 10 MB maximum upload size.", status_code=413)

    expected_format, mime_type = sniff_image_signature(raw_bytes)

    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            probe.verify()
    except Image.DecompressionBombError as exc:
        raise ImageValidationError("Image pixel dimensions exceed safety limits.", status_code=413) from exc
    except Exception as exc:
        raise ImageValidationError("File could not be decoded as a valid image.") from exc

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            detected_format = (img.format or "").upper()
            if detected_format not in ALLOWED_FORMATS or detected_format != expected_format:
                raise ImageValidationError(
                    "Image file contents do not match a supported PNG, JPEG, or WebP container.",
                    status_code=415,
                )

            normalized = ImageOps.exif_transpose(img)
            width, height = normalized.size

            if width < MIN_DIMENSION or height < MIN_DIMENSION:
                raise ImageValidationError(
                    f"Image is too small. Minimum dimensions are {MIN_DIMENSION}x{MIN_DIMENSION} pixels."
                )
            if width > MAX_DIMENSION or height > MAX_DIMENSION:
                raise ImageValidationError(
                    f"Image is too large. Maximum dimensions are {MAX_DIMENSION}x{MAX_DIMENSION} pixels."
                )
            if width * height > MAX_PIXELS:
                raise ImageValidationError(
                    "Image resolution exceeds the 36-megapixel safety limit.",
                    status_code=413,
                )

            # Re-encode cleanly to strip EXIF, comments, or trailing polyglot bytes
            # while preserving alpha channel for the model's white-compositing step.
            safe_mode = "RGBA" if normalized.mode in ("RGBA", "LA", "PA") or "transparency" in normalized.info else "RGB"
            reencoded = normalized.convert(safe_mode)
            out = io.BytesIO()
            reencoded.save(out, format="PNG")
            clean_bytes = out.getvalue()
    except ImageValidationError:
        raise
    except Image.DecompressionBombError as exc:
        raise ImageValidationError("Image pixel dimensions exceed safety limits.", status_code=413) from exc
    except Exception as exc:
        raise ImageValidationError("Unable to process the uploaded image.") from exc

    return CleanImagePayload(
        clean_bytes=clean_bytes,
        format=expected_format,
        mime_type=mime_type,
        width=width,
        height=height,
        original_byte_size=len(raw_bytes),
    )
