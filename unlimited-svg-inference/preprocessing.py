"""Image validation, preprocessing, and SVG extraction for baidu/Unlimited-SVG.

Kept free of CUDA/torch/spaces imports so it can be unit-tested cleanly on CPU
environments and reused identically by the ZeroGPU inference server.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Tuple
from xml.etree import ElementTree

from PIL import Image, ImageOps

INPUT_RESOLUTION = 2048
PAD_GRAY = (127, 127, 127)
WHITE = (255, 255, 255)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB hard cap
MIN_IMAGE_DIM = 16
MAX_IMAGE_DIM = 8192
MAX_IMAGE_PIXELS = 36_000_000  # decompression bomb guard

ALLOWED_FORMATS = {"PNG", "JPEG", "WEBP"}

# Enforce Pillow decompression bomb protection globally when this module loads.
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS


class ImageValidationError(ValueError):
    """Raised when uploaded image bytes fail format, size, or dimension checks."""


@dataclass(frozen=True)
class ValidatedImageInfo:
    format: str
    mime_type: str
    width: int
    height: int
    byte_size: int


def detect_image_mime_from_bytes(data: bytes) -> Tuple[str, str]:
    """Identify PNG, JPEG, or WebP strictly from magic bytes (never client headers)."""
    if len(data) < 12:
        raise ImageValidationError("Image payload is too small to be a valid image.")

    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "PNG", "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "JPEG", "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "WEBP", "image/webp"

    raise ImageValidationError("Unsupported image format. Only PNG, JPEG, and WebP are accepted.")


def flatten_alpha(image: Image.Image) -> Image.Image:
    """Composite transparent pixels onto white so alpha areas do not turn black.

    Matches the official baidu/Unlimited-SVG model card preprocessing contract.
    """
    if image.mode not in ("RGBA", "LA", "PA") and "transparency" not in image.info:
        return image.convert("RGB")
    rgba = image.convert("RGBA")
    white = Image.new("RGB", rgba.size, WHITE)
    white.paste(rgba, mask=rgba.getchannel("A"))
    return white


def validate_and_prepare_image(raw_bytes: bytes, dest_path: Path) -> ValidatedImageInfo:
    """Validate raw upload bytes and write the 2048x2048 gray-padded PNG input.

    Steps strictly follow baidu/Unlimited-SVG's model card:
      1. Enforce 10 MB max byte size.
      2. Sniff magic bytes (PNG / JPEG / WebP only).
      3. Verify structural integrity and pixel bounds with Pillow.
      4. Apply EXIF orientation transpose.
      5. Composite transparent pixels onto white.
      6. Aspect-ratio pad onto a 2048x2048 RGB (127, 127, 127) canvas via BICUBIC.
    """
    if not raw_bytes:
        raise ImageValidationError("Empty upload.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise ImageValidationError(
            f"Image exceeds maximum size of {MAX_UPLOAD_BYTES // (1024 * 1024)} MB."
        )

    expected_format, mime_type = detect_image_mime_from_bytes(raw_bytes)

    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            probe.verify()
    except Image.DecompressionBombError as exc:
        raise ImageValidationError("Image pixel dimensions exceed safety limits.") from exc
    except Exception as exc:
        raise ImageValidationError("Corrupted or unreadable image file.") from exc

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            actual_format = (img.format or "").upper()
            if actual_format not in ALLOWED_FORMATS or actual_format != expected_format:
                raise ImageValidationError("Image container does not match its file signature.")

            transposed = ImageOps.exif_transpose(img)
            width, height = transposed.size

            if width < MIN_IMAGE_DIM or height < MIN_IMAGE_DIM:
                raise ImageValidationError(
                    f"Image dimensions must be at least {MIN_IMAGE_DIM}x{MIN_IMAGE_DIM} pixels."
                )
            if width > MAX_IMAGE_DIM or height > MAX_IMAGE_DIM:
                raise ImageValidationError(
                    f"Image dimensions must not exceed {MAX_IMAGE_DIM}x{MAX_IMAGE_DIM} pixels."
                )
            if width * height > MAX_IMAGE_PIXELS:
                raise ImageValidationError("Image exceeds maximum allowed pixel count.")

            flattened = flatten_alpha(transposed)
            padded = ImageOps.pad(
                flattened,
                (INPUT_RESOLUTION, INPUT_RESOLUTION),
                method=Image.Resampling.BICUBIC,
                color=PAD_GRAY,
            )
            dest_path.parent.mkdir(parents=True, exist_ok=True)
            padded.save(dest_path, format="PNG")
    except ImageValidationError:
        raise
    except Image.DecompressionBombError as exc:
        raise ImageValidationError("Image pixel dimensions exceed safety limits.") from exc
    except Exception as exc:
        raise ImageValidationError("Failed to decode image for model preprocessing.") from exc

    return ValidatedImageInfo(
        format=expected_format,
        mime_type=mime_type,
        width=width,
        height=height,
        byte_size=len(raw_bytes),
    )


_SVG_PATTERN = re.compile(r"<svg\b.*?</svg>", re.DOTALL | re.IGNORECASE)


def extract_complete_svg(raw_text: str) -> str | None:
    """Extract the first complete, XML-well-formed <svg>...</svg> block if present."""
    if not raw_text:
        return None
    match = _SVG_PATTERN.search(raw_text)
    if match is None:
        return None
    candidate = match.group(0).strip()
    try:
        ElementTree.fromstring(candidate)
    except ElementTree.ParseError:
        return None
    return candidate
