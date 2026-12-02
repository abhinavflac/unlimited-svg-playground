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
    <div className="flex h-full flex-col gap-4">
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5"
        style={{ borderColor: "var(--pk-line)" }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 pr-2">
            <span className="folio-square" />
            <h2
              className="folio-mono text-[11px] uppercase tracking-[0.08em]"
              style={{ color: "var(--pk-text)" }}
            >
              Vector Output
            </h2>
          </div>

          <div
            className="flex items-center border"
            style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-inset)" }}
          >
            {(["light", "checker", "dark"] as const).map((mode, idx) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBackdrop(mode)}
                className="folio-mono px-2 py-1 text-[10px] uppercase tracking-[0.06em] transition-colors"
                style={{
                  borderLeft: idx > 0 ? "1px solid var(--pk-line)" : undefined,
                  backgroundColor: backdrop === mode ? "var(--pk-strong-bg)" : "transparent",
                  color: backdrop === mode ? "var(--pk-strong-fg)" : "var(--pk-soft)",
                }}
              >
                {mode}
              </button>
            ))}
          </div>

          <div
            className="flex items-center border"
            style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-inset)" }}
          >
            <button
              type="button"
              onClick={() => stepZoom(-1)}
              disabled={!svgPreviewUrl || zoom <= ZOOM_STEPS[0]}
              aria-label="Zoom out"
              className="p-1.5 transition-opacity disabled:opacity-30"
              style={{ color: "var(--pk-soft)" }}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span
              className="folio-mono min-w-[46px] border-x px-1.5 text-center text-[10px]"
              style={{ borderColor: "var(--pk-line)", color: "var(--pk-text)" }}
            >
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => stepZoom(1)}
              disabled={!svgPreviewUrl || zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
              aria-label="Zoom in"
              className="p-1.5 transition-opacity disabled:opacity-30"
              style={{ color: "var(--pk-soft)" }}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              disabled={!svgPreviewUrl || zoom === 1}
              aria-label="Reset zoom"
              className="border-l p-1.5 transition-opacity disabled:opacity-30"
              style={{ borderColor: "var(--pk-line)", color: "var(--pk-soft)" }}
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
            className="folio-mono inline-flex items-center gap-1.5 border px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-colors disabled:cursor-not-allowed disabled:opacity-35"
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
                <span>Copy SVG</span>
              </>
            )}
          </button>

          <DownloadButton svgSource={svgSource} sourceFilename={sourceFilename} />
        </div>
      </div>

      <div
        className="relative flex min-h-[380px] flex-1 items-center justify-center overflow-auto border"
        style={{
          borderColor: "var(--pk-line)",
          backgroundColor: "var(--pk-inset)",
        }}
      >
        {isBusy && (
          <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
            <Loader2
              className="mb-4 h-7 w-7 animate-spin"
              style={{ color: "var(--pk-accent-ink)" }}
            />
            <p className="text-sm" style={{ color: "var(--pk-text)" }}>
              {statusMessage || "Running model inference..."}
            </p>
            <div
              className="folio-mono mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] uppercase tracking-[0.05em]"
              style={{ color: "var(--pk-soft)" }}
            >
              <span>ELAPSED {formatDurationMs(elapsedMs)}</span>
              {take > 0 && <span>· TAKE {take}</span>}
              {tokensGenerated > 0 && <span>· {tokensGenerated.toLocaleString()} TOKENS</span>}
            </div>
            <p className="folio-mono mt-4 text-[11px]" style={{ color: "var(--pk-muted)" }}>
              Complex graphics can take 15–120 seconds on GPU while vector paths stream.
            </p>
          </div>
        )}

        {!isBusy && phase === "error" && (
          <div className="flex max-w-md flex-col items-center px-6 py-10 text-center">
            <div
              className="mb-3 flex h-10 w-10 items-center justify-center border"
              style={{
                borderColor: "var(--pk-danger-border)",
                backgroundColor: "var(--pk-danger-bg)",
                color: "var(--pk-danger-text)",
              }}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <p className="text-sm" style={{ color: "var(--pk-text)" }}>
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
              className="folio-mono mt-4 inline-flex items-center gap-1.5 border px-3 py-1.5 text-[11px] uppercase tracking-[0.06em]"
              style={{
                borderColor: "var(--pk-line)",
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
            {/* Isolated image context: browser blocks SVG scripts, external requests, and DOM access */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={svgPreviewUrl}
              alt="Generated SVG vector reconstruction"
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: "center center",
              }}
              className="max-h-[420px] max-w-full object-contain transition-transform duration-150"
            />
          </div>
        )}

        {!isBusy && phase === "idle" && (
          <div className="flex max-w-xs flex-col items-center px-6 py-10 text-center">
            <span className="folio-square mb-3" />
            <p
              className="folio-mono text-[11px] uppercase tracking-[0.1em]"
              style={{ color: "var(--pk-soft)" }}
            >
              Vector Output Canvas
            </p>
            <p
              className="folio-mono mt-2.5 text-[11px] leading-relaxed"
              style={{ color: "var(--pk-muted)" }}
            >
              Upload a PNG, JPEG, or WebP image on the left and start conversion to preview the
              reconstructed SVG in an isolated canvas.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
