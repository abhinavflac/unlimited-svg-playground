"use client";

import { useState } from "react";
import { Columns2, SlidersHorizontal } from "lucide-react";

interface ComparisonViewerProps {
  originalUrl: string;
  svgPreviewUrl: string;
}

type CompareMode = "side-by-side" | "slider";

export function ComparisonViewer({ originalUrl, svgPreviewUrl }: ComparisonViewerProps) {
  const [mode, setMode] = useState<CompareMode>("side-by-side");
  const [splitPercent, setSplitPercent] = useState<number>(50);

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-zinc-100">Visual Comparison</h2>
          <p className="text-xs text-zinc-500">
            Compare the original raster upload against the reconstructed SVG output.
          </p>
        </div>

        <div className="flex items-center rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
          <button
            type="button"
            onClick={() => setMode("side-by-side")}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors ${
              mode === "side-by-side"
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Side by Side</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("slider")}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs transition-colors ${
              mode === "slider"
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Split Overlay</span>
          </button>
        </div>
      </div>

      {mode === "side-by-side" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <figure className="flex flex-col overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
            <figcaption className="border-b border-zinc-800/80 px-3 py-2 font-mono text-[11px] text-zinc-400">
              Original Raster
            </figcaption>
            <div className="flex h-[320px] items-center justify-center bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={originalUrl}
                alt="Original uploaded image"
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </figure>

          <figure className="flex flex-col overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
            <figcaption className="border-b border-zinc-800/80 px-3 py-2 font-mono text-[11px] text-blue-400">
              Generated SVG
            </figcaption>
            <div className="flex h-[320px] items-center justify-center bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={svgPreviewUrl}
                alt="Generated SVG output"
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </figure>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="relative h-[380px] overflow-hidden rounded-md border border-zinc-800 bg-white">
            {/* Base layer: Generated SVG */}
            <div className="absolute inset-0 flex items-center justify-center p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={svgPreviewUrl}
                alt="Generated SVG layer"
                className="max-h-full max-w-full select-none object-contain"
              />
            </div>

            {/* Clipped layer: Original Raster */}
            <div
              className="absolute inset-0 flex items-center justify-center p-4"
              style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={originalUrl}
                alt="Original raster layer"
                className="max-h-full max-w-full select-none object-contain"
              />
            </div>

            {/* Divider line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px bg-blue-500"
              style={{ left: `${splitPercent}%` }}
            />

            <span className="pointer-events-none absolute left-3 top-3 rounded bg-zinc-950/85 px-2 py-0.5 font-mono text-[11px] text-zinc-200">
              Original
            </span>
            <span className="pointer-events-none absolute right-3 top-3 rounded bg-zinc-950/85 px-2 py-0.5 font-mono text-[11px] text-blue-300">
              SVG
            </span>
          </div>

          <div className="flex items-center gap-3 px-1">
            <span className="font-mono text-[11px] text-zinc-500">Original</span>
            <input
              type="range"
              min={0}
              max={100}
              value={splitPercent}
              onChange={(e) => setSplitPercent(Number(e.target.value))}
              aria-label="Comparison split position"
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-blue-500"
            />
            <span className="font-mono text-[11px] text-zinc-500">SVG</span>
          </div>
        </div>
      )}
    </div>
  );
}
