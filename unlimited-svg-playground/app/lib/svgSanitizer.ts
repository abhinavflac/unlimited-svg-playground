import { XMLParser, XMLValidator } from "fast-xml-parser";

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_SVG_BYTES = 8 * 1024 * 1024;
const MAX_SVG_NODES = 100_000;

const ALLOWED_ELEMENTS = new Set<string>([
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
]);

const FORBIDDEN_ELEMENTS = new Set<string>([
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
]);

const ALLOWED_ATTRIBUTES = new Set<string>([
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
  "xmlns",
]);

const SAFE_STYLE_PROPERTIES = new Set<string>([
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
]);

const TEXT_ELEMENTS = new Set<string>(["text", "tspan", "textPath", "title", "desc"]);
const LOCAL_FRAGMENT_RE = /^#[A-Za-z_][A-Za-z0-9_.:-]*$/;
const URL_FUNC_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
const DANGEROUS_VALUE_RE =
  /(javascript\s*:|vbscript\s*:|data\s*:|expression\s*\(|@import|behavior\s*:|-moz-binding|https?:\/\/|\/\/)/i;
const FORBIDDEN_PROLOG_RE = /<!\s*(DOCTYPE|ENTITY)\b|<\?\s*xml-stylesheet\b/i;

export class SvgSanitizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SvgSanitizationError";
  }
}

export interface SanitizedSvgOutput {
  svg: string;
  removedItems: number;
  elementCount: number;
}

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeXmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function isSafeAttrValue(attrName: string, value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;

  if (attrName === "xmlns") {
    return trimmed === SVG_NS;
  }

  if (attrName === "href" || attrName === "xlink:href") {
    return LOCAL_FRAGMENT_RE.test(trimmed);
  }

  for (const match of trimmed.matchAll(URL_FUNC_RE)) {
    const target = (match[2] ?? "").trim();
    if (!LOCAL_FRAGMENT_RE.test(target)) {
      return false;
    }
  }

  const withoutLocalUrls = trimmed.replace(URL_FUNC_RE, "");
  if (DANGEROUS_VALUE_RE.test(withoutLocalUrls)) {
    return false;
  }

  return true;
}

function sanitizeInlineStyle(rawStyle: string): { style: string; removed: number } {
  const kept: string[] = [];
  let removed = 0;

  for (const decl of rawStyle.split(";")) {
    const trimmed = decl.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(":");
    if (colon <= 0) {
      removed += 1;
      continue;
    }
    const prop = trimmed.slice(0, colon).trim().toLowerCase();
    const val = trimmed.slice(colon + 1).trim();
    if (!SAFE_STYLE_PROPERTIES.has(prop) || !isSafeAttrValue(prop, val)) {
      removed += 1;
      continue;
    }
    kept.push(`${prop}:${val}`);
  }

  return { style: kept.join(";"), removed };
}

type OrderedNode = Record<string, unknown>;

const xmlParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: false,
  htmlEntities: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  commentPropName: "#comment",
});

export function sanitizeSvgXml(rawInput: string): SanitizedSvgOutput {
  if (!rawInput || typeof rawInput !== "string") {
    throw new SvgSanitizationError("Empty SVG payload.");
  }

  const byteLen = new TextEncoder().encode(rawInput).byteLength;
  if (byteLen > MAX_SVG_BYTES) {
    throw new SvgSanitizationError("SVG document exceeds maximum allowed size.");
  }

  if (FORBIDDEN_PROLOG_RE.test(rawInput)) {
    throw new SvgSanitizationError("SVG contains forbidden XML DOCTYPE, ENTITY, or stylesheet prolog.");
  }

  const svgMatch = rawInput.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!svgMatch) {
    throw new SvgSanitizationError("Output does not contain a complete <svg>...</svg> document.");
  }

  const candidate = svgMatch[0].trim();
  const validation = XMLValidator.validate(candidate, { allowBooleanAttributes: false });
  if (validation !== true) {
    throw new SvgSanitizationError(`Invalid SVG XML: ${validation.err.msg}`);
  }

  let parsed: OrderedNode[];
  try {
    parsed = xmlParser.parse(candidate) as OrderedNode[];
  } catch (err) {
    throw new SvgSanitizationError(
      `Failed to parse SVG XML: ${err instanceof Error ? err.message : "unknown error"}`
    );
  }

  const rootNode = parsed.find((node) => {
    const key = Object.keys(node).find((k) => k !== ":@" && k !== "#comment" && k !== "#text");
    return key?.toLowerCase() === "svg";
  });

  if (!rootNode) {
    throw new SvgSanitizationError("Root XML element must be <svg>.");
  }

  let removedItems = 0;
  let elementCount = 0;

  function serializeNode(node: OrderedNode, parentTag: string | null): string {
    if ("#comment" in node) {
      removedItems += 1;
      return "";
    }

    if ("#text" in node) {
      const textVal = String(node["#text"] ?? "");
      if (parentTag && TEXT_ELEMENTS.has(parentTag)) {
        return escapeXmlText(textVal);
      }
      return "";
    }

    const tagName = Object.keys(node).find((k) => k !== ":@");
    if (!tagName) return "";

    const localTag = tagName.includes(":") ? tagName.split(":").pop() ?? "" : tagName;
    if (FORBIDDEN_ELEMENTS.has(localTag.toLowerCase()) || !ALLOWED_ELEMENTS.has(localTag)) {
      removedItems += 1;
      return "";
    }

    elementCount += 1;
    if (elementCount > MAX_SVG_NODES) {
      throw new SvgSanitizationError("SVG exceeds maximum safe element count.");
    }

    const rawAttrs = (node[":@"] as Record<string, string> | undefined) ?? {};
    const safeAttrs = new Map<string, string>();

    for (const [prefixedKey, rawVal] of Object.entries(rawAttrs)) {
      const key = prefixedKey.startsWith("@_") ? prefixedKey.slice(2) : prefixedKey;
      const val = String(rawVal ?? "");

      if (key.toLowerCase().startsWith("on")) {
        removedItems += 1;
        continue;
      }

      if (key.startsWith("xmlns:")) {
        removedItems += 1;
        continue;
      }

      if (!ALLOWED_ATTRIBUTES.has(key)) {
        removedItems += 1;
        continue;
      }

      if (key === "style") {
        const cleaned = sanitizeInlineStyle(val);
        removedItems += cleaned.removed;
        if (cleaned.style) {
          safeAttrs.set("style", cleaned.style);
        }
        continue;
      }

      if (!isSafeAttrValue(key, val)) {
        removedItems += 1;
        continue;
      }

      const normalizedKey = key === "xlink:href" ? "href" : key;
      safeAttrs.set(normalizedKey, val.trim());
    }

    if (parentTag === null) {
      safeAttrs.set("xmlns", SVG_NS);
    }

    const attrString = Array.from(safeAttrs.entries())
      .map(([k, v]) => ` ${k}="${escapeXmlAttr(v)}"`)
      .join("");

    const children = (node[tagName] as OrderedNode[] | undefined) ?? [];
    const serializedChildren = children.map((child) => serializeNode(child, localTag)).join("");

    if (!serializedChildren) {
      return `<${localTag}${attrString}/>`;
    }
    return `<${localTag}${attrString}>${serializedChildren}</${localTag}>`;
  }

  const sanitized = serializeNode(rootNode, null);
  if (!sanitized.startsWith("<svg")) {
    throw new SvgSanitizationError("Sanitized output did not yield a valid <svg> root.");
  }

  return {
    svg: sanitized,
    removedItems,
    elementCount,
  };
}
