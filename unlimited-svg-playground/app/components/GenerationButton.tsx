"use client";

import { ArrowRight, Loader2, Square } from "lucide-react";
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
    <div className="flex flex-col gap-3 border-t border-zinc-800/80 pt-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">Decoding Temperature</span>
          <span className="font-mono text-[11px] text-zinc-500">
            T = {activePreset.temperature.toFixed(1)}
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="Decoding temperature preset"
          className="grid grid-cols-3 gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-1"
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
                className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                  selected
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-zinc-500">{activePreset.description}</p>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onConvert}
          disabled={!canConvert || isBusy}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
        >
          {isBusy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Generating SVG...</span>
            </>
          ) : (
            <>
              <span>Convert to SVG</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>

        {isBusy && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-xs font-medium text-zinc-300 transition-colors hover:border-red-800 hover:text-red-300"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Cancel</span>
          </button>
        )}
      </div>
    </div>
  );
}
