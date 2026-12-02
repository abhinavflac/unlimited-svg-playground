"use client";

import { useMemo, useState } from "react";
import { Check, Code2, Copy, WrapText } from "lucide-react";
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
    <div className="folio-card">
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5"
        style={{ borderColor: "var(--pk-line)" }}
      >
        <div className="flex items-center gap-2.5">
          <Code2 className="h-4 w-4" style={{ color: "var(--pk-accent-ink)" }} />
          <h2
            className="folio-mono text-xs uppercase tracking-[0.08em]"
            style={{ color: "var(--pk-text)" }}
          >
            Raw SVG Source
          </h2>
          <span
            className="folio-mono text-[11px] uppercase tracking-[0.04em]"
            style={{ color: "var(--pk-soft)" }}
          >
            {formatBytes(stats.bytes)} · {stats.lines.toLocaleString()} LINES
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWrapLines((v) => !v)}
            className="folio-mono inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              borderColor: wrapLines ? "var(--pk-strong-bg)" : "var(--pk-line)",
              backgroundColor: wrapLines ? "var(--pk-strong-bg)" : "var(--pk-inset)",
              color: wrapLines ? "var(--pk-strong-fg)" : "var(--pk-soft)",
            }}
          >
            <WrapText className="h-3.5 w-3.5" />
            <span>Wrap</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="folio-mono inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              borderColor: "var(--pk-line)",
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
        className={`folio-mono max-h-[380px] overflow-auto p-5 text-xs leading-relaxed ${
          wrapLines ? "whitespace-pre-wrap break-all" : "whitespace-pre"
        }`}
        style={{ backgroundColor: "var(--pk-inset)", color: "var(--pk-text)" }}
      >
        <code>{svgSource}</code>
      </pre>
    </div>
  );
}
