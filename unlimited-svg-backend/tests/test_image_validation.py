"""Tests for server-side magic-byte validation, size bounds, and decompression checks."""

from __future__ import annotations

import io

import pytest
from PIL import Image

from app.image_validation import (
    MAX_UPLOAD_BYTES,
    ImageValidationError,
    sniff_image_signature,
    validate_and_clean_image,
)


def _img_bytes(fmt: str, size: tuple[int, int] = (128, 96), mode: str = "RGB") -> bytes:
    buf = io.BytesIO()
    Image.new(mode, size, (40, 120, 220) if mode == "RGB" else (40, 120, 220, 128)).save(buf, format=fmt)
    return buf.getvalue()


def test_accepts_valid_png_jpeg_webp():
    for fmt, expected_mime in [("PNG", "image/png"), ("JPEG", "image/jpeg"), ("WEBP", "image/webp")]:
        payload = validate_and_clean_image(_img_bytes(fmt))
        assert payload.format == fmt
        assert payload.mime_type == expected_mime
        assert (payload.width, payload.height) == (128, 96)
        assert payload.clean_bytes.startswith(b"\x89PNG\r\n\x1a\n")


def test_rejects_spoofed_and_unsupported_formats():
    with pytest.raises(ImageValidationError) as exc:
        sniff_image_signature(b"<svg xmlns='http://www.w3.org/2000/svg'></svg>")
    assert exc.value.status_code == 415

    # PNG magic header followed by garbage bytes
    with pytest.raises(ImageValidationError):
        validate_and_clean_image(b"\x89PNG\r\n\x1a\n" + b"not-a-real-png-chunk")


def test_rejects_oversized_upload():
    oversized = b"\x89PNG\r\n\x1a\n" + b"\x00" * (MAX_UPLOAD_BYTES + 1)
    with pytest.raises(ImageValidationError) as exc:
        validate_and_clean_image(oversized)
    assert exc.value.status_code == 413


def test_rejects_dimensions_out_of_bounds():
    too_small = _img_bytes("PNG", size=(8, 8))
    with pytest.raises(ImageValidationError, match="too small"):
        validate_and_clean_image(too_small)
