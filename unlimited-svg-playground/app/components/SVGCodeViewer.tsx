"use client";

import { useMemo, useState } from "react";
import { Check, Copy, WrapText } from "lucide-react";
import { PixelArrow } from "@/app/components/BrandIcons";
import { formatBytes } from "@/app/lib/format";

interface SVGCodeViewerProps {
  svgSource: string;
}

export function SVGCodeViewer({ svgSource }: SVGCodeViewerProps) {
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(true);

  const stats = useMemo(() => {
    const bytes = new TextEncoder().encode(svgSource).byteLength;
    const lines = svgSource.split("\n").length;
    return { bytes, lines };
  }, [svgSource]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(svgSource);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <PixelArrow size={16} />
          <h2 className="folio-display text-xl" style={{ color: "var(--pk-text)" }}>
            SVG Source
          </h2>
          <span
            className="folio-mono text-[11px] uppercase"
            style={{ color: "var(--pk-soft)" }}
          >
            {formatBytes(stats.bytes)} · {stats.lines.toLocaleString()} lines
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWrapLines((v) => !v)}
            className="folio-mono inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              backgroundColor: wrapLines ? "var(--pk-strong-bg)" : "var(--pk-weak-bg)",
              color: wrapLines ? "var(--pk-strong-fg)" : "var(--pk-soft)",
            }}
          >
            <WrapText className="h-3.5 w-3.5" />
            <span>Wrap</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="folio-mono inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.06em]"
            style={{
              backgroundColor: "var(--pk-weak-bg)",
              color: "var(--pk-weak-fg)",
            }}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" style={{ color: "var(--pk-accent-ink)" }} />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy source</span>
              </>
            )}
          </button>
        </div>
      </div>

      <pre
        className={`folio-ibm max-h-[400px] overflow-auto p-5 text-xs leading-relaxed ${
          wrapLines ? "whitespace-pre-wrap break-all" : "whitespace-pre"
        }`}
        style={{
          backgroundColor: "var(--pk-card)",
          outline: "1px solid var(--pk-line)",
          color: "var(--pk-text)",
        }}
      >
        <code>{svgSource}</code>
      </pre>
    </div>
  );
}
