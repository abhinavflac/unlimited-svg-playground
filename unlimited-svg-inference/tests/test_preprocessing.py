"""Unit tests for baidu/Unlimited-SVG preprocessing and SVG extraction."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from PIL import Image

from preprocessing import (
    INPUT_RESOLUTION,
    MAX_UPLOAD_BYTES,
    PAD_GRAY,
    ImageValidationError,
    detect_image_mime_from_bytes,
    extract_complete_svg,
    validate_and_prepare_image,
)


def _make_image_bytes(fmt: str, size: tuple[int, int], mode: str = "RGB", color=(20, 80, 200)) -> bytes:
    buf = io.BytesIO()
    img = Image.new(mode, size, color)
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_detect_mime_accepts_png_jpeg_webp():
    assert detect_image_mime_from_bytes(_make_image_bytes("PNG", (64, 64))) == ("PNG", "image/png")
    assert detect_image_mime_from_bytes(_make_image_bytes("JPEG", (64, 64))) == ("JPEG", "image/jpeg")
    assert detect_image_mime_from_bytes(_make_image_bytes("WEBP", (64, 64))) == ("WEBP", "image/webp")


def test_detect_mime_rejects_svg_or_html_spoof():
    with pytest.raises(ImageValidationError):
        detect_image_mime_from_bytes(b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")
    with pytest.raises(ImageValidationError):
        detect_image_mime_from_bytes(b"GIF89a\x01\x00\x01\x00\x00\x00\x00;")


def test_alpha_flattened_to_white_and_padded_to_2048_gray(tmp_path: Path):
    # Fully transparent 200x100 PNG should become white inside the padded region,
    # surrounded by RGB(127, 127, 127) letterbox bars on top/bottom.
    raw = _make_image_bytes("PNG", (200, 100), mode="RGBA", color=(0, 0, 0, 0))
    out = tmp_path / "prepared.png"
    info = validate_and_prepare_image(raw, out)

    assert info.format == "PNG"
    assert (info.width, info.height) == (200, 100)
    assert out.is_file()

    with Image.open(out) as prepared:
        assert prepared.mode == "RGB"
        assert prepared.size == (INPUT_RESOLUTION, INPUT_RESOLUTION)
        # Top-left corner is in the gray padding bar
        assert prepared.getpixel((10, 10)) == PAD_GRAY
        # Center of the canvas is inside the transparent PNG -> composited onto white
        assert prepared.getpixel((INPUT_RESOLUTION // 2, INPUT_RESOLUTION // 2)) == (255, 255, 255)


def test_rejects_oversized_and_too_small_images(tmp_path: Path):
    with pytest.raises(ImageValidationError, match="10 MB"):
        validate_and_prepare_image(b"\x89PNG\r\n\x1a\n" + b"0" * (MAX_UPLOAD_BYTES + 1), tmp_path / "big.png")

    tiny = _make_image_bytes("PNG", (8, 8))
    with pytest.raises(ImageValidationError, match="at least 16x16"):
        validate_and_prepare_image(tiny, tmp_path / "tiny.png")


def test_extract_complete_svg():
    raw = 'prefix <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg> trailing'
    svg = extract_complete_svg(raw)
    assert svg is not None
    assert svg.startswith("<svg") and svg.endswith("</svg>")

    assert extract_complete_svg("<svg><path d='M0 0'") is None
    assert extract_complete_svg("<svg><unclosed></svg>") is None
