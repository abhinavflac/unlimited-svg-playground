"use client";

import { useRef } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { formatBytes } from "@/app/lib/format";
import type { UploadedImageFile } from "@/app/types/conversion";

interface ImagePreviewProps {
  image: UploadedImageFile;
  onReplace: (file: File) => void;
  onClear: () => void;
  disabled?: boolean;
}

function formatMimeLabel(mime: string): string {
  if (mime === "image/png") return "PNG";
  if (mime === "image/jpeg") return "JPEG";
  if (mime === "image/webp") return "WEBP";
  return mime.toUpperCase();
}

export function ImagePreview({
  image,
  onReplace,
  onClear,
  disabled = false,
}: ImagePreviewProps) {
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative flex h-[280px] items-center justify-center overflow-hidden border p-4"
        style={{
          borderColor: "var(--pk-line)",
          backgroundColor: "var(--pk-inset)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.previewUrl}
          alt="Uploaded input preview"
          className="max-h-full max-w-full object-contain"
        />
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-2 border px-3 py-2.5"
        style={{
          borderColor: "var(--pk-line)",
          backgroundColor: "var(--pk-inset)",
        }}
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs" style={{ color: "var(--pk-text)" }} title={image.name}>
            {image.name}
          </p>
          <p
            className="folio-mono mt-0.5 text-[11px] uppercase tracking-[0.04em]"
            style={{ color: "var(--pk-soft)" }}
          >
            {formatMimeLabel(image.mimeType)}
            {image.width && image.height ? ` · ${image.width}×${image.height}PX` : ""}
            {` · ${formatBytes(image.sizeBytes)}`}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => replaceInputRef.current?.click()}
            className="folio-mono inline-flex items-center gap-1.5 border px-2.5 py-1.5 text-[11px] uppercase tracking-[0.05em] transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              borderColor: "var(--pk-line)",
              backgroundColor: "var(--pk-weak-bg)",
              color: "var(--pk-weak-fg)",
            }}
          >
            <RefreshCw className="h-3 w-3" />
            <span>Replace</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={onClear}
            aria-label="Remove image"
            className="inline-flex items-center justify-center border p-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              borderColor: "var(--pk-line)",
              backgroundColor: "var(--pk-weak-bg)",
              color: "var(--pk-soft)",
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <input
          ref={replaceInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          disabled={disabled}
          onChange={(e) => {
            const next = e.target.files?.[0];
            if (next) onReplace(next);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
