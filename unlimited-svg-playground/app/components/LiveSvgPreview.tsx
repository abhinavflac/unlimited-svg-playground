"use client";

import { useEffect, useRef, useState } from "react";

interface LiveSvgPreviewProps {
  source: string;
  className?: string;
}

const REVOKE_DELAY_MS = 4000;

/**
 * Renders an in-progress SVG as it streams.
 *
 * The model emits elements sequentially, so we cut the buffer at the last
 * complete tag and auto-close whatever is still open. Anything truncated
 * mid-attribute simply never reaches the browser.
 */
function closePartialSvg(input: string): string | null {
  const start = input.indexOf("<svg");
  if (start < 0) return null;

  let svg = input.slice(start);

  const lastClose = svg.lastIndexOf(">");
  if (lastClose < 0) return null;
  svg = svg.slice(0, lastClose + 1);

  const danglingOpen = svg.lastIndexOf("<");
  if (danglingOpen > lastClose) svg = svg.slice(0, danglingOpen);

  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<script\b[^>]*>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/&(?!(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][\w:-]*);)/g, "&amp;");

  const openTags: string[] = [];
  const tagRe = /<\/?([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(svg)) !== null) {
    const [full, name, , selfClosing] = match;
    if (full.startsWith("</")) {
      const index = openTags.lastIndexOf(name.toLowerCase());
      if (index >= 0) openTags.length = index;
    } else if (!selfClosing) {
      openTags.push(name.toLowerCase());
    }
  }

  if (!/^<svg[^>]*\sxmlns=/i.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  let closed = svg;
  for (let i = openTags.length - 1; i >= 0; i -= 1) {
    if (openTags[i] !== "svg") closed += `</${openTags[i]}>`;
  }
  if (!/<\/svg>\s*$/i.test(closed)) closed += "</svg>";

  return closed;
}

export function LiveSvgPreview({ source, className = "" }: LiveSvgPreviewProps) {
  const [url, setUrl] = useState<string | null>(null);
  const activeUrl = useRef<string | null>(null);
  const pendingRevoke = useRef<number[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const closed = closePartialSvg(source);
      if (!closed) return;

      const nextUrl = URL.createObjectURL(
        new Blob([closed], { type: "image/svg+xml;charset=utf-8" })
      );
      const previous = activeUrl.current;
      activeUrl.current = nextUrl;
      setUrl(nextUrl);

      if (previous) {
        const id = window.setTimeout(() => URL.revokeObjectURL(previous), REVOKE_DELAY_MS);
        pendingRevoke.current.push(id);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [source]);

  useEffect(() => {
    return () => {
      pendingRevoke.current.forEach((id) => window.clearTimeout(id));
      pendingRevoke.current = [];
      if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
      activeUrl.current = null;
    };
  }, []);

  if (!url) return null;

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img src={url} alt="Live SVG reconstruction in progress" className={className} />
  );
}
