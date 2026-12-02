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
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-zinc-400" />
          <h2 className="text-sm font-medium text-zinc-100">Raw SVG Source</h2>
          <span className="font-mono text-[11px] text-zinc-500">
            {formatBytes(stats.bytes)} · {stats.lines.toLocaleString()} lines
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWrapLines((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
              wrapLines
                ? "border-zinc-700 bg-zinc-800 text-zinc-100"
                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <WrapText className="h-3.5 w-3.5" />
            <span>Wrap</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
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
        className={`max-h-[380px] overflow-auto bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-300 ${
          wrapLines ? "whitespace-pre-wrap break-all" : "whitespace-pre"
        }`}
      >
        <code>{svgSource}</code>
      </pre>
    </div>
  );
}
