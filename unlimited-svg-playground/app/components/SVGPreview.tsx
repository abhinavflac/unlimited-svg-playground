"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { LiveSvgPreview } from "@/app/components/LiveSvgPreview";
import { formatDurationMs } from "@/app/lib/format";
import type { PlaygroundPhase } from "@/app/hooks/useSvgConversion";

type CanvasBackdrop = "light" | "checker" | "dark";

interface SVGPreviewProps {
  phase: PlaygroundPhase;
  statusMessage: string;
  elapsedMs: number;
  take: number;
  tokensGenerated: number;
  svgPreviewUrl: string | null;
  liveSource?: string;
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
  svgPreviewUrl,
  liveSource = "",
  errorMessage,
  onRetry,
}: SVGPreviewProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [backdrop, setBackdrop] = useState<CanvasBackdrop>("light");

  const isBusy = phase === "submitting" || phase === "processing";
  const showControls = !isBusy && phase === "completed" && Boolean(svgPreviewUrl);
  const drawingLive = isBusy && liveSource.includes("<svg");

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
    <div className="workspace-frame">
      <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-auto">
        {isBusy && !drawingLive && (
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

        {drawingLive && (
          <div className="relative flex min-h-full min-w-full items-center justify-center bg-white p-6">
            <LiveSvgPreview
              source={liveSource}
              className="max-h-[400px] max-w-full object-contain"
            />

            <span
              className="folio-mono absolute left-3 top-3 inline-flex items-center gap-1.5 px-2 py-1 text-[10px] uppercase tracking-[0.1em]"
              style={{ backgroundColor: "var(--pk-accent)", color: "var(--pk-accent-fg)" }}
            >
              <span
                className="inline-block h-1.5 w-1.5 animate-pulse"
                style={{ backgroundColor: "var(--pk-accent-fg)" }}
              />
              Drawing live
            </span>

            <div
              className="folio-mono absolute bottom-3 left-3 flex flex-wrap items-center gap-3 text-[10px] uppercase tracking-[0.06em]"
              style={{ color: "#5c5c58" }}
            >
              <span>{formatDurationMs(elapsedMs)}</span>
              {tokensGenerated > 0 && <span>{tokensGenerated.toLocaleString()} tokens</span>}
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

        {showControls && svgPreviewUrl && (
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
              className="max-h-[400px] max-w-full object-contain transition-transform duration-150"
            />
          </div>
        )}

        {!isBusy && phase === "idle" && (
          <div className="flex max-w-xs flex-col items-center px-6 py-10 text-center">
            <p className="folio-display text-[17px]" style={{ color: "var(--pk-text)" }}>
              Vector output renders here
            </p>
            <p
              className="folio-mono mt-2 text-[10px] uppercase leading-relaxed tracking-[0.06em]"
              style={{ color: "var(--pk-muted)" }}
            >
              Isolated SVG preview · zoom, backdrop, download
            </p>
          </div>
        )}
      </div>

      {showControls && (
        <div
          className="pointer-events-auto absolute bottom-3 right-3 flex items-center gap-1 border px-1.5 py-1"
          style={{
            borderColor: "var(--pk-line-strong)",
            background: "color-mix(in srgb, var(--pk-card) 88%, transparent)",
            WebkitBackdropFilter: "blur(10px)",
            backdropFilter: "blur(10px)",
          }}
        >
          {(["light", "checker", "dark"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setBackdrop(mode)}
              aria-label={`${mode} backdrop`}
              title={`${mode} backdrop`}
              className={`h-4 w-4 ${mode === "checker" ? "svg-checkerboard" : ""}`}
              style={{
                backgroundColor:
                  mode === "light" ? "#ffffff" : mode === "dark" ? "#101010" : undefined,
                outline:
                  backdrop === mode
                    ? "1px solid var(--pk-accent)"
                    : "1px solid var(--pk-line-strong)",
                outlineOffset: backdrop === mode ? "1px" : 0,
              }}
            />
          ))}

          <span
            className="mx-1 h-3 w-px"
            style={{ backgroundColor: "var(--pk-line-strong)" }}
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={() => stepZoom(-1)}
            disabled={zoom <= ZOOM_STEPS[0]}
            aria-label="Zoom out"
            className="p-0.5 transition-opacity disabled:opacity-30"
            style={{ color: "var(--pk-text)" }}
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span
            className="folio-mono min-w-[34px] text-center text-[10px]"
            style={{ color: "var(--pk-soft)" }}
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => stepZoom(1)}
            disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
            aria-label="Zoom in"
            className="p-0.5 transition-opacity disabled:opacity-30"
            style={{ color: "var(--pk-text)" }}
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
