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
    <div className="folio-card p-5 sm:p-6">
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b pb-4"
        style={{ borderColor: "var(--pk-line)" }}
      >
        <div>
          <div className="flex items-center gap-2">
            <span className="folio-square" />
            <h2
              className="folio-mono text-xs uppercase tracking-[0.08em]"
              style={{ color: "var(--pk-text)" }}
            >
              Visual Comparison
            </h2>
          </div>
          <p className="folio-mono mt-1 text-[11px]" style={{ color: "var(--pk-soft)" }}>
            Compare original raster input against the reconstructed SVG output.
          </p>
        </div>

        <div
          className="flex items-center border"
          style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-inset)" }}
        >
          <button
            type="button"
            onClick={() => setMode("side-by-side")}
            className="folio-mono inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              backgroundColor: mode === "side-by-side" ? "var(--pk-accent)" : "transparent",
              color: mode === "side-by-side" ? "var(--pk-accent-fg)" : "var(--pk-soft)",
            }}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Side by Side</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("slider")}
            className="folio-mono inline-flex items-center gap-1.5 border-l px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              borderColor: "var(--pk-line)",
              backgroundColor: mode === "slider" ? "var(--pk-accent)" : "transparent",
              color: mode === "slider" ? "var(--pk-accent-fg)" : "var(--pk-soft)",
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Split Overlay</span>
          </button>
        </div>
      </div>

      {mode === "side-by-side" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <figure
            className="flex flex-col overflow-hidden border"
            style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-inset)" }}
          >
            <figcaption
              className="folio-mono border-b px-3 py-2 text-[11px] uppercase tracking-[0.06em]"
              style={{ borderColor: "var(--pk-line)", color: "var(--pk-soft)" }}
            >
              01 / Original Raster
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

          <figure
            className="flex flex-col overflow-hidden border"
            style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-inset)" }}
          >
            <figcaption
              className="folio-mono border-b px-3 py-2 text-[11px] uppercase tracking-[0.06em]"
              style={{ borderColor: "var(--pk-line)", color: "var(--pk-accent-ink)" }}
            >
              02 / Generated SVG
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
          <div
            className="relative h-[380px] overflow-hidden border bg-white"
            style={{ borderColor: "var(--pk-line)" }}
          >
            <div className="absolute inset-0 flex items-center justify-center p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={svgPreviewUrl}
                alt="Generated SVG layer"
                className="max-h-full max-w-full select-none object-contain"
              />
            </div>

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

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-[2px]"
              style={{ left: `${splitPercent}%`, backgroundColor: "#c9fd34" }}
            />

            <span className="folio-mono pointer-events-none absolute left-3 top-3 bg-[#121212] px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-[#f5f5f6]">
              Original
            </span>
            <span className="folio-mono pointer-events-none absolute right-3 top-3 bg-[#c9fd34] px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] text-[#0a0a0a]">
              SVG
            </span>
          </div>

          <div className="flex items-center gap-3 px-1">
            <span
              className="folio-mono text-[11px] uppercase tracking-[0.06em]"
              style={{ color: "var(--pk-soft)" }}
            >
              Original
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={splitPercent}
              onChange={(e) => setSplitPercent(Number(e.target.value))}
              aria-label="Comparison split position"
              className="h-1 flex-1 cursor-pointer appearance-none bg-neutral-700"
              style={{ accentColor: "#c9fd34" }}
            />
            <span
              className="folio-mono text-[11px] uppercase tracking-[0.06em]"
              style={{ color: "var(--pk-soft)" }}
            >
              SVG
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
