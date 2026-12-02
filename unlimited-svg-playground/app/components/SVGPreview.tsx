"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { DownloadButton } from "@/app/components/DownloadButton";
import { formatDurationMs } from "@/app/lib/format";
import type { PlaygroundPhase } from "@/app/hooks/useSvgConversion";

type CanvasBackdrop = "light" | "checker" | "dark";

interface SVGPreviewProps {
  phase: PlaygroundPhase;
  statusMessage: string;
  elapsedMs: number;
  take: number;
  tokensGenerated: number;
  svgSource: string | null;
  svgPreviewUrl: string | null;
  sourceFilename?: string | null;
  errorMessage: string | null;
  onRetry: () => void;
}

const ZOOM_STEPS = [0.5, 0.75, 1, 1.5, 2, 3];

export function SVGPreview({
  phase,
  statusMessage,
  elapsedMs,
  take,
  tokensGenerated,
  svgSource,
  svgPreviewUrl,
  sourceFilename,
  errorMessage,
  onRetry,
}: SVGPreviewProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [backdrop, setBackdrop] = useState<CanvasBackdrop>("light");
  const [copied, setCopied] = useState(false);

  const isBusy = phase === "submitting" || phase === "processing";

  const handleCopy = async () => {
    if (!svgSource) return;
    try {
      await navigator.clipboard.writeText(svgSource);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const stepZoom = (direction: -1 | 1) => {
    setZoom((current) => {
      const idx = ZOOM_STEPS.findIndex((z) => z >= current);
      if (direction === 1) {
        return ZOOM_STEPS[
          Math.min(ZOOM_STEPS.length - 1, (idx === -1 ? ZOOM_STEPS.length - 1 : idx) + 1)
        ];
      }
      return ZOOM_STEPS[Math.max(0, idx <= 0 ? 0 : idx - 1)];
    });
  };

  const backdropStyle =
    backdrop === "light"
      ? { backgroundColor: "#ffffff" }
      : backdrop === "dark"
        ? { backgroundColor: "#101010" }
        : undefined;

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative flex min-h-[420px] w-full items-center justify-center overflow-auto lg:min-h-[480px]"
        style={{
          backgroundColor: "var(--pk-card)",
          outline: "1px solid var(--pk-line)",
        }}
      >
        {isBusy && (
          <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
            <Loader2
              className="mb-4 h-6 w-6 animate-spin"
              style={{ color: "var(--pk-accent-ink)" }}
            />
            <p className="folio-display text-base" style={{ color: "var(--pk-text)" }}>
              {statusMessage || "Running model inference..."}
            </p>
            <div
              className="folio-mono mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] uppercase"
              style={{ color: "var(--pk-soft)" }}
            >
              <span>{formatDurationMs(elapsedMs)}</span>
              {take > 0 && <span>· Take {take}</span>}
              {tokensGenerated > 0 && <span>· {tokensGenerated.toLocaleString()} tokens</span>}
            </div>
          </div>
        )}

        {!isBusy && phase === "error" && (
          <div className="flex max-w-md flex-col items-center px-6 py-10 text-center">
            <AlertTriangle
              className="mb-3 h-5 w-5"
              style={{ color: "var(--pk-danger-text)" }}
            />
            <p className="folio-display text-base" style={{ color: "var(--pk-text)" }}>
              Conversion failed
            </p>
            <p
              className="folio-mono mt-2 text-xs leading-relaxed"
              style={{ color: "var(--pk-soft)" }}
            >
              {errorMessage || "An error occurred while converting the image."}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="folio-mono mt-5 inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.06em]"
              style={{
                backgroundColor: "var(--pk-weak-bg)",
                color: "var(--pk-weak-fg)",
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Try again</span>
            </button>
          </div>
        )}

        {!isBusy && phase === "completed" && svgPreviewUrl && (
          <div
            className={`flex min-h-full min-w-full items-center justify-center p-6 ${
              backdrop === "checker" ? "svg-checkerboard" : ""
            }`}
            style={backdropStyle}
          >
            {/* Isolated image context: browser disables SVG scripts and external fetches */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={svgPreviewUrl}
              alt="Generated SVG vector reconstruction"
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: "center center",
              }}
              className="max-h-[440px] max-w-full object-contain transition-transform duration-150"
            />
          </div>
        )}

        {!isBusy && phase === "idle" && (
          <div className="flex max-w-xs flex-col items-center px-6 py-10 text-center">
            <p className="folio-display text-[17px]" style={{ color: "var(--pk-text)" }}>
              Vector output renders here
            </p>
            <p
              className="folio-mono mt-2 text-[11px] uppercase leading-relaxed"
              style={{ color: "var(--pk-muted)" }}
            >
              Isolated SVG preview · zoom, copy source, or download
            </p>
          </div>
        )}
      </div>

      {/* Clean unboxed control row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1">
            {(["light", "checker", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBackdrop(mode)}
                className="folio-mono px-2 py-1 text-[10px] uppercase tracking-[0.06em] transition-colors"
                style={{
                  backgroundColor: backdrop === mode ? "var(--pk-strong-bg)" : "var(--pk-weak-bg)",
                  color: backdrop === mode ? "var(--pk-strong-fg)" : "var(--pk-soft)",
                }}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepZoom(-1)}
              disabled={!svgPreviewUrl || zoom <= ZOOM_STEPS[0]}
              aria-label="Zoom out"
              className="p-1.5 transition-opacity disabled:opacity-30"
              style={{ backgroundColor: "var(--pk-weak-bg)", color: "var(--pk-text)" }}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span
              className="folio-mono min-w-[42px] text-center text-[11px]"
              style={{ color: "var(--pk-soft)" }}
            >
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => stepZoom(1)}
              disabled={!svgPreviewUrl || zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
              aria-label="Zoom in"
              className="p-1.5 transition-opacity disabled:opacity-30"
              style={{ backgroundColor: "var(--pk-weak-bg)", color: "var(--pk-text)" }}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              disabled={!svgPreviewUrl || zoom === 1}
              aria-label="Reset zoom"
              className="p-1.5 transition-opacity disabled:opacity-30"
              style={{ backgroundColor: "var(--pk-weak-bg)", color: "var(--pk-text)" }}
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!svgSource}
            className="folio-mono inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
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
                <span>Copy SVG</span>
              </>
            )}
          </button>

          <DownloadButton svgSource={svgSource} sourceFilename={sourceFilename} />
        </div>
      </div>
    </div>
  );
}
