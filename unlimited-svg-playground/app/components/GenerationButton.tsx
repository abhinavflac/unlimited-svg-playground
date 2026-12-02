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
    <div className="flex flex-col gap-4 border-t pt-5" style={{ borderColor: "var(--pk-line)" }}>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span
            className="folio-mono text-[11px] uppercase tracking-[0.06em]"
            style={{ color: "var(--pk-soft)" }}
          >
            Decoding Temperature
          </span>
          <span
            className="folio-mono text-[11px] uppercase tracking-[0.06em]"
            style={{ color: "var(--pk-accent-ink)" }}
          >
            T = {activePreset.temperature.toFixed(1)}
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="Decoding temperature preset"
          className="grid grid-cols-3 border"
          style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-inset)" }}
        >
          {DECODING_PRESETS.map((option, idx) => {
            const selected = option.id === preset;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={isBusy}
                onClick={() => onPresetChange(option.id)}
                className="folio-mono px-2.5 py-2 text-[11px] uppercase tracking-[0.05em] transition-colors disabled:opacity-50"
                style={{
                  borderLeft: idx > 0 ? "1px solid var(--pk-line)" : undefined,
                  backgroundColor: selected ? "var(--pk-accent)" : "transparent",
                  color: selected ? "var(--pk-accent-fg)" : "var(--pk-soft)",
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <p className="folio-mono text-[11px] leading-relaxed" style={{ color: "var(--pk-muted)" }}>
          {activePreset.description}
        </p>
      </div>

      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={onConvert}
          disabled={!canConvert || isBusy}
          className="pk-btn flex-1"
        >
          <span className="pk-btn__cell pk-btn__cell--in" aria-hidden="true">
            <PixelArrow size={16} />
          </span>

          <span className="pk-btn__box">
            <span>{isBusy ? "Generating SVG..." : "Convert to SVG"}</span>
            <span className="text-[11px] opacity-60">
              {isBusy ? "GPU" : `T=${activePreset.temperature.toFixed(1)}`}
            </span>
          </span>

          <span className="pk-btn__cell" aria-hidden="true">
            {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PixelArrow size={16} />}
          </span>
        </button>

        {isBusy && (
          <button
            type="button"
            onClick={onCancel}
            className="folio-mono inline-flex items-center gap-1.5 border px-3.5 text-[11px] uppercase tracking-[0.06em] transition-colors"
            style={{
              borderColor: "var(--pk-danger-border)",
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
