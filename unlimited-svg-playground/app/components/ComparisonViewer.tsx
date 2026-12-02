"use client";

import { useCallback, useState } from "react";
import { Columns2, SlidersHorizontal } from "lucide-react";
import { PixelReveal } from "@/app/components/PixelReveal";

interface ComparisonViewerProps {
  originalUrl: string;
  svgPreviewUrl: string;
}

type CompareMode = "side-by-side" | "slider";

export function ComparisonViewer({ originalUrl, svgPreviewUrl }: ComparisonViewerProps) {
  const [mode, setMode] = useState<CompareMode>("side-by-side");
  const [splitPercent, setSplitPercent] = useState<number>(50);

  const getHeadingSize = useCallback(() => {
    const vw = window.innerWidth;
    if (vw <= 640) return Math.max(26, vw * 0.072);
    if (vw <= 1024) return Math.max(32, vw * 0.044);
    return Math.min(48, Math.max(34, vw * 0.03));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 aria-label="Comparison" className="min-w-0">
          <span className="sr-only">Comparison</span>
          <PixelReveal
            text="Comparison"
            fontFamily="'GT Standard Trial', 'Lay Grotesk', sans-serif"
            lineHeight={0.95}
            letterSpacingEm={-0.04}
            getFontSize={getHeadingSize}
          />
        </h2>

        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode("side-by-side")}
            className="folio-mono inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              backgroundColor: mode === "side-by-side" ? "var(--pk-accent)" : "var(--pk-weak-bg)",
              color: mode === "side-by-side" ? "var(--pk-accent-fg)" : "var(--pk-soft)",
            }}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Side by Side</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("slider")}
            className="folio-mono inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              backgroundColor: mode === "slider" ? "var(--pk-accent)" : "var(--pk-weak-bg)",
              color: mode === "slider" ? "var(--pk-accent-fg)" : "var(--pk-soft)",
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Split Overlay</span>
          </button>
        </div>
      </div>

      {mode === "side-by-side" ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <figure className="relative flex h-[340px] items-center justify-center bg-white p-6" style={{ outline: "1px solid var(--pk-line)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={originalUrl}
              alt="Original uploaded image"
              className="max-h-full max-w-full object-contain"
            />
            <figcaption className="pj-tag pointer-events-none absolute bottom-3 right-3">
              Original Raster
            </figcaption>
          </figure>

          <figure className="relative flex h-[340px] items-center justify-center bg-white p-6" style={{ outline: "1px solid var(--pk-line)" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={svgPreviewUrl}
              alt="Generated SVG output"
              className="max-h-full max-w-full object-contain"
            />
            <figcaption className="pj-tag pointer-events-none absolute bottom-3 right-3">
              Generated SVG
            </figcaption>
          </figure>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div
            className="relative h-[400px] overflow-hidden bg-white"
            style={{ outline: "1px solid var(--pk-line)" }}
          >
            <div className="absolute inset-0 flex items-center justify-center p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={svgPreviewUrl}
                alt="Generated SVG layer"
                className="max-h-full max-w-full select-none object-contain"
              />
            </div>

            <div
              className="absolute inset-0 flex items-center justify-center p-6"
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

            <span className="pj-tag pointer-events-none absolute left-3 top-3">Original</span>
            <span className="folio-mono pointer-events-none absolute right-3 top-3 bg-[#c9fd34] px-2.5 py-1 text-[10px] uppercase tracking-[0.06em] text-[#0a0a0a]">
              SVG
            </span>
          </div>

          <div className="flex items-center gap-4">
            <span
              className="folio-mono text-[11px] uppercase"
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
              className="folio-mono text-[11px] uppercase"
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
