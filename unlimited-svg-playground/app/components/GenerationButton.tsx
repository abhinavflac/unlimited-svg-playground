"use client";

import { Loader2, Square } from "lucide-react";
import { PixelArrow } from "@/app/components/BrandIcons";
import { DECODING_PRESETS, type DecodingPresetId } from "@/app/types/conversion";

interface GenerationButtonProps {
  preset: DecodingPresetId;
  onPresetChange: (preset: DecodingPresetId) => void;
  onConvert: () => void;
  onCancel: () => void;
  canConvert: boolean;
  isBusy: boolean;
}

export function GenerationButton({
  preset,
  onPresetChange,
  onConvert,
  onCancel,
  canConvert,
  isBusy,
}: GenerationButtonProps) {
  const activePreset = DECODING_PRESETS.find((p) => p.id === preset) ?? DECODING_PRESETS[0];

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="radiogroup"
            aria-label="Decoding temperature preset"
            className="inline-flex items-center gap-1.5"
          >
            {DECODING_PRESETS.map((option) => {
              const selected = option.id === preset;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isBusy}
                  onClick={() => onPresetChange(option.id)}
                  className="folio-mono px-2.5 py-1.5 text-[11px] uppercase tracking-[0.05em] transition-colors disabled:opacity-45"
                  style={{
                    backgroundColor: selected ? "var(--pk-accent)" : "var(--pk-weak-bg)",
                    color: selected ? "var(--pk-accent-fg)" : "var(--pk-soft)",
                  }}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <span className="folio-mono text-[11px] uppercase" style={{ color: "var(--pk-soft)" }}>
            T={activePreset.temperature.toFixed(1)}
          </span>
        </div>

        <p className="folio-mono text-[11px]" style={{ color: "var(--pk-muted)" }}>
          {activePreset.description}
        </p>
      </div>

      <div className="flex flex-none items-stretch gap-2.5">
        <button
          type="button"
          onClick={onConvert}
          disabled={!canConvert || isBusy}
          className="hero-btn w-full sm:w-[248px]"
        >
          <span className="hero-btn__arrow hero-btn__arrow--left" aria-hidden="true">
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PixelArrow size={15} />}
          </span>
          <span className="hero-btn__arrow hero-btn__arrow--right" aria-hidden="true">
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PixelArrow size={15} />}
          </span>
          <span className="hero-btn__box">
            {isBusy ? "GENERATING SVG..." : "CONVERT TO SVG"}
          </span>
        </button>

        {isBusy && (
          <button
            type="button"
            onClick={onCancel}
            className="folio-mono inline-flex items-center gap-1.5 px-3.5 text-[11px] uppercase tracking-[0.06em]"
            style={{
              backgroundColor: "var(--pk-danger-bg)",
              color: "var(--pk-danger-text)",
            }}
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop</span>
          </button>
        )}
      </div>
    </div>
  );
}
