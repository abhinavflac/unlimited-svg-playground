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
      // Clipboard API may be blocked in insecure contexts
    }
  };

  const stepZoom = (direction: -1 | 1) => {
    setZoom((current) => {
      const idx = ZOOM_STEPS.findIndex((z) => z >= current);
      if (direction === 1) {
        return ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, (idx === -1 ? ZOOM_STEPS.length - 1 : idx) + 1)];
      }
      return ZOOM_STEPS[Math.max(0, (idx <= 0 ? 0 : idx - 1))];
    });
  };

  const backdropClass =
    backdrop === "light"
      ? "bg-white"
      : backdrop === "dark"
        ? "bg-zinc-950"
        : "svg-checkerboard";

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
            {(["light", "checker", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBackdrop(mode)}
                className={`rounded px-2 py-1 text-[11px] capitalize transition-colors ${
                  backdrop === mode
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
            <button
              type="button"
              onClick={() => stepZoom(-1)}
              disabled={!svgPreviewUrl || zoom <= ZOOM_STEPS[0]}
              aria-label="Zoom out"
              className="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[44px] text-center font-mono text-[11px] text-zinc-400">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => stepZoom(1)}
              disabled={!svgPreviewUrl || zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
              aria-label="Zoom in"
              className="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              disabled={!svgPreviewUrl || zoom === 1}
              aria-label="Reset zoom"
              className="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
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
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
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

      <div className="relative flex min-h-[360px] flex-1 items-center justify-center overflow-auto rounded-lg border border-zinc-800 bg-zinc-950">
        {isBusy && (
          <div className="flex max-w-sm flex-col items-center px-6 py-10 text-center">
            <Loader2 className="mb-4 h-7 w-7 animate-spin text-blue-500" />
            <p className="text-sm font-medium text-zinc-200">
              {statusMessage || "Running model inference..."}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 font-mono text-xs text-zinc-500">
              <span>Elapsed {formatDurationMs(elapsedMs)}</span>
              {take > 0 && <span>· Take {take}</span>}
              {tokensGenerated > 0 && <span>· {tokensGenerated.toLocaleString()} tokens</span>}
            </div>
            <p className="mt-4 text-xs text-zinc-500">
              Complex graphics can take 30–180 seconds on ZeroGPU as the model emits vector paths.
            </p>
          </div>
        )}

        {!isBusy && phase === "error" && (
          <div className="flex max-w-md flex-col items-center px-6 py-10 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-red-900/70 bg-red-950/40 text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-zinc-100">Conversion failed</p>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              {errorMessage || "An error occurred while converting the image."}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Try again</span>
            </button>
          </div>
        )}

        {!isBusy && phase === "completed" && svgPreviewUrl && (
          <div
            className={`flex min-h-full min-w-full items-center justify-center p-6 ${backdropClass}`}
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
            <p className="font-mono text-xs uppercase tracking-wider text-zinc-600">
              Vector Output Canvas
            </p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">
              Upload a PNG, JPEG, or WebP image on the left and start conversion to preview the
              reconstructed SVG in an isolated canvas.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
