"""Security tests for SVG XML parsing and sanitization."""

from __future__ import annotations

import pytest

from app.svg_sanitizer import SvgSanitizationError, extract_and_sanitize_svg


def test_preserves_clean_vector_svg():
    raw = """
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100">
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#111111" />
          <stop offset="100%" stop-color="#3b82f6" />
        </linearGradient>
      </defs>
      <g id="layer1">
        <path d="M 10 10 L 190 90 Z" fill="url(#g1)" stroke="#ffffff" stroke-width="2" />
        <circle cx="50" cy="50" r="20" fill="#222" />
        <text x="10" y="95" font-size="12" fill="#e4e4e7">Vector</text>
      </g>
    </svg>
    """
    result = extract_and_sanitize_svg(raw)
    assert result.removed_items == 0
    assert "<path" in result.svg
    assert 'fill="url(#g1)"' in result.svg
    assert "<text" in result.svg


def test_strips_scripts_event_handlers_foreign_object_and_external_refs():
    malicious = """
    <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
         viewBox="0 0 100 100" onload="alert(1)">
      <script>alert('xss')</script>
      <foreignObject width="100" height="100">
        <div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(2)"/></div>
      </foreignObject>
      <a xlink:href="javascript:alert(3)"><rect width="50" height="50"/></a>
      <image href="https://evil.example/tracker.png" width="10" height="10"/>
      <use xlink:href="https://evil.example/sprites.svg#bad" />
      <use xlink:href="#safeShape" />
      <rect id="safeShape" width="40" height="40" onclick="steal()"
            style="fill:red;background-image:url(https://evil.example/x);stroke:blue" />
      <path d="M0 0 L10 10" fill="url(https://evil.example/grad)" stroke="#fff" />
    </svg>
    """
    result = extract_and_sanitize_svg(malicious)
    lower = result.svg.lower()
    assert "<script" not in lower
    assert "foreignobject" not in lower
    assert "onload" not in lower
    assert "onclick" not in lower
    assert "onerror" not in lower
    assert "javascript:" not in lower
    assert "evil.example" not in lower
    assert "<image" not in lower
    assert 'href="#safeShape"' in result.svg
    assert 'style="fill:red;stroke:blue"' in result.svg
    assert result.removed_items >= 7


def test_rejects_xxe_and_billion_laughs_entity_bombs():
    xxe = """<!DOCTYPE svg [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
    <svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>"""
    with pytest.raises(SvgSanitizationError):
        extract_and_sanitize_svg(xxe)


def test_rejects_incomplete_or_malformed_svg():
    with pytest.raises(SvgSanitizationError):
        extract_and_sanitize_svg("<svg><rect width='10' height='10'")
