"""Strict XML parsing and allowlist sanitization for generated SVG documents.

Uses defusedxml to block XXE, entity expansion bombs, and external DTDs, then
rebuilds a clean SVG tree containing only safe vector elements, safe attributes,
and strictly local fragment references (#id).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from xml.etree import ElementTree as StdET

import defusedxml.ElementTree as DefusedET
from defusedxml.common import DefusedXmlException

SVG_NS = "http://www.w3.org/2000/svg"
XLINK_NS = "http://www.w3.org/1999/xlink"

MAX_SVG_BYTES = 8 * 1024 * 1024  # 8 MB output cap
MAX_SVG_NODES = 100_000

ALLOWED_ELEMENTS: frozenset[str] = frozenset(
    {
        "svg",
        "g",
        "defs",
        "symbol",
        "use",
        "title",
        "desc",
        "path",
        "rect",
        "circle",
        "ellipse",
        "line",
        "polyline",
        "polygon",
        "text",
        "tspan",
        "textPath",
        "linearGradient",
        "radialGradient",
        "stop",
        "clipPath",
        "mask",
        "pattern",
        "marker",
        "filter",
        "feBlend",
        "feColorMatrix",
        "feComponentTransfer",
        "feFuncR",
        "feFuncG",
        "feFuncB",
        "feFuncA",
        "feComposite",
        "feConvolveMatrix",
        "feDiffuseLighting",
        "feDisplacementMap",
        "feDistantLight",
        "feDropShadow",
        "feFlood",
        "feGaussianBlur",
        "feMerge",
        "feMergeNode",
        "feMorphology",
        "feOffset",
        "fePointLight",
        "feSpecularLighting",
        "feSpotLight",
        "feTile",
        "feTurbulence",
    }
)

FORBIDDEN_ELEMENTS: frozenset[str] = frozenset(
    {
        "script",
        "foreignobject",
        "iframe",
        "object",
        "embed",
        "audio",
        "video",
        "canvas",
        "style",
        "link",
        "meta",
        "a",
        "image",
        "animate",
        "animatemotion",
        "animatetransform",
        "set",
        "handler",
        "listener",
    }
)

ALLOWED_ATTRIBUTES: frozenset[str] = frozenset(
    {
        "id",
        "class",
        "viewBox",
        "width",
        "height",
        "x",
        "y",
        "x1",
        "y1",
        "x2",
        "y2",
        "cx",
        "cy",
        "r",
        "rx",
        "ry",
        "d",
        "points",
        "dx",
        "dy",
        "rotate",
        "transform",
        "transform-origin",
        "preserveAspectRatio",
        "fill",
        "fill-opacity",
        "fill-rule",
        "stroke",
        "stroke-width",
        "stroke-opacity",
        "stroke-linecap",
        "stroke-linejoin",
        "stroke-miterlimit",
        "stroke-dasharray",
        "stroke-dashoffset",
        "opacity",
        "color",
        "visibility",
        "display",
        "overflow",
        "clip-path",
        "clip-rule",
        "mask",
        "filter",
        "mix-blend-mode",
        "isolation",
        "paint-order",
        "shape-rendering",
        "vector-effect",
        "font-family",
        "font-size",
        "font-weight",
        "font-style",
        "font-variant",
        "letter-spacing",
        "word-spacing",
        "text-anchor",
        "text-decoration",
        "dominant-baseline",
        "alignment-baseline",
        "baseline-shift",
        "textLength",
        "lengthAdjust",
        "startOffset",
        "offset",
        "stop-color",
        "stop-opacity",
        "gradientUnits",
        "gradientTransform",
        "spreadMethod",
        "fx",
        "fy",
        "fr",
        "patternUnits",
        "patternContentUnits",
        "patternTransform",
        "clipPathUnits",
        "maskUnits",
        "maskContentUnits",
        "markerWidth",
        "markerHeight",
        "markerUnits",
        "marker-start",
        "marker-mid",
        "marker-end",
        "refX",
        "refY",
        "orient",
        "filterUnits",
        "primitiveUnits",
        "color-interpolation-filters",
        "in",
        "in2",
        "result",
        "stdDeviation",
        "mode",
        "type",
        "values",
        "operator",
        "k1",
        "k2",
        "k3",
        "k4",
        "flood-color",
        "flood-opacity",
        "radius",
        "edgeMode",
        "scale",
        "xChannelSelector",
        "yChannelSelector",
        "baseFrequency",
        "numOctaves",
        "seed",
        "stitchTiles",
        "surfaceScale",
        "specularConstant",
        "specularExponent",
        "diffuseConstant",
        "azimuth",
        "elevation",
        "z",
        "pointsAtX",
        "pointsAtY",
        "pointsAtZ",
        "limitingConeAngle",
        "tableValues",
        "slope",
        "intercept",
        "amplitude",
        "exponent",
        "version",
        "style",
        "href",
        "xlink:href",
        "xml:space",
    }
)

_LOCAL_FRAGMENT_RE = re.compile(r"^#[A-Za-z_][A-Za-z0-9_.:-]*$")
_URL_FUNC_RE = re.compile(r"url\(\s*(['\"]?)(.*?)\1\s*\)", re.IGNORECASE)
_DANGEROUS_VALUE_RE = re.compile(
    r"(javascript\s*:|vbscript\s*:|data\s*:|expression\s*\(|@import|behavior\s*:|-moz-binding|https?://|//)",
    re.IGNORECASE,
)
_SVG_EXTRACT_RE = re.compile(r"<svg\b.*?</svg>", re.DOTALL | re.IGNORECASE)

SAFE_STYLE_PROPERTIES: frozenset[str] = frozenset(
    {
        "fill",
        "fill-opacity",
        "fill-rule",
        "stroke",
        "stroke-width",
        "stroke-opacity",
        "stroke-linecap",
        "stroke-linejoin",
        "stroke-miterlimit",
        "stroke-dasharray",
        "stroke-dashoffset",
        "opacity",
        "color",
        "visibility",
        "display",
        "clip-path",
        "clip-rule",
        "mask",
        "filter",
        "mix-blend-mode",
        "isolation",
        "paint-order",
        "font-family",
        "font-size",
        "font-weight",
        "font-style",
        "letter-spacing",
        "text-anchor",
        "dominant-baseline",
        "stop-color",
        "stop-opacity",
        "transform",
        "transform-origin",
    }
)


class SvgSanitizationError(ValueError):
    """Raised when SVG output cannot be safely parsed or sanitized."""


@dataclass(frozen=True)
class SanitizedSvgResult:
    svg: str
    removed_items: int
    element_count: int


def _local_name(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[1]
    return tag


def _is_safe_attribute_value(attr_name: str, value: str) -> bool:
    stripped = value.strip()
    if not stripped:
        return True

    if attr_name in ("href", "xlink:href"):
        return bool(_LOCAL_FRAGMENT_RE.match(stripped))

    # Allow url(#local-id) references only (e.g. fill="url(#grad1)")
    for match in _URL_FUNC_RE.finditer(stripped):
        target = match.group(2).strip()
        if not _LOCAL_FRAGMENT_RE.match(target):
            return False

    without_safe_urls = _URL_FUNC_RE.sub("", stripped)
    if _DANGEROUS_VALUE_RE.search(without_safe_urls):
        return False

    return True


def _sanitize_inline_style(raw_style: str) -> tuple[str, int]:
    kept: list[str] = []
    removed = 0
    for declaration in raw_style.split(";"):
        declaration = declaration.strip()
        if not declaration:
            continue
        if ":" not in declaration:
            removed += 1
            continue
        prop, val = declaration.split(":", 1)
        prop_clean = prop.strip().lower()
        val_clean = val.strip()
        if prop_clean not in SAFE_STYLE_PROPERTIES or not _is_safe_attribute_value(prop_clean, val_clean):
            removed += 1
            continue
        kept.append(f"{prop_clean}:{val_clean}")
    return ";".join(kept), removed


def extract_and_sanitize_svg(raw_text: str) -> SanitizedSvgResult:
    """Extract <svg>...</svg>, parse safely with defusedxml, and allowlist-sanitize."""
    if not raw_text:
        raise SvgSanitizationError("Empty SVG output from model.")
    if len(raw_text.encode("utf-8")) > MAX_SVG_BYTES:
        raise SvgSanitizationError("Generated SVG exceeds maximum safe size limit.")

    match = _SVG_EXTRACT_RE.search(raw_text)
    if match is None:
        raise SvgSanitizationError("Model output did not contain a complete <svg>...</svg> document.")

    candidate = match.group(0).strip()

    try:
        parsed_root = DefusedET.fromstring(candidate.encode("utf-8"))
    except (DefusedXmlException, StdET.ParseError) as exc:
        raise SvgSanitizationError(f"Invalid or unsafe SVG XML structure: {exc}") from exc

    if _local_name(parsed_root.tag).lower() != "svg":
        raise SvgSanitizationError("Root XML element is not <svg>.")

    removed_items = 0
    element_count = 0

    def _clone_safe(src: StdET.Element) -> StdET.Element | None:
        nonlocal removed_items, element_count
        tag_name = _local_name(src.tag)
        if tag_name.lower() in FORBIDDEN_ELEMENTS or tag_name not in ALLOWED_ELEMENTS:
            removed_items += 1
            return None

        element_count += 1
        if element_count > MAX_SVG_NODES:
            raise SvgSanitizationError("Generated SVG exceeds maximum allowed element count.")

        clean_el = StdET.Element(tag_name)

        for raw_key, raw_val in src.attrib.items():
            if raw_key.startswith(f"{{{XLINK_NS}}}"):
                attr_name = f"xlink:{_local_name(raw_key)}"
            elif raw_key.startswith("{http://www.w3.org/XML/1998/namespace}"):
                attr_name = f"xml:{_local_name(raw_key)}"
            elif "}" in raw_key:
                removed_items += 1
                continue
            else:
                attr_name = raw_key

            # Block every inline event handler attribute (onload, onclick, onerror, ...)
            if attr_name.lower().startswith("on"):
                removed_items += 1
                continue

            if attr_name not in ALLOWED_ATTRIBUTES:
                removed_items += 1
                continue

            if attr_name == "style":
                cleaned_style, dropped = _sanitize_inline_style(raw_val)
                removed_items += dropped
                if cleaned_style:
                    clean_el.set("style", cleaned_style)
                continue

            if not _is_safe_attribute_value(attr_name, raw_val):
                removed_items += 1
                continue

            # Normalize xlink:href to SVG2 href while keeping only #local fragments
            target_key = "href" if attr_name == "xlink:href" else attr_name
            clean_el.set(target_key, raw_val.strip())

        if src.text and tag_name in ("text", "tspan", "textPath", "title", "desc"):
            clean_el.text = src.text
        elif src.text and src.text.strip():
            # Preserve harmless formatting whitespace; strip unexpected raw text in container nodes
            clean_el.text = None
        if src.tail and src.tail.strip() and tag_name in ("tspan", "textPath"):
            clean_el.tail = src.tail

        for child in src:
            cloned_child = _clone_safe(child)
            if cloned_child is not None:
                clean_el.append(cloned_child)

        return clean_el

    clean_root = _clone_safe(parsed_root)
    if clean_root is None:
        raise SvgSanitizationError("SVG root element could not be sanitized.")

    clean_root.set("xmlns", SVG_NS)
    if "viewBox" not in clean_root.attrib:
        w = clean_root.attrib.get("width", "2048").replace("px", "").strip()
        h = clean_root.attrib.get("height", "2048").replace("px", "").strip()
        try:
            wf, hf = float(w), float(h)
            if wf > 0 and hf > 0:
                clean_root.set("viewBox", f"0 0 {int(wf) if wf.is_integer() else wf} {int(hf) if hf.is_integer() else hf}")
        except ValueError:
            pass

    serialized = StdET.tostring(clean_root, encoding="unicode", method="xml")
    return SanitizedSvgResult(
        svg=serialized,
        removed_items=removed_items,
        element_count=element_count,
    )
