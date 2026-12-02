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
        className="relative flex aspect-[4/3] min-h-[300px] w-full items-center justify-center overflow-hidden p-5"
        style={{
          backgroundColor: "var(--pk-card)",
          outline: "1px solid var(--pk-line)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.previewUrl}
          alt="Uploaded input preview"
          className="max-h-full max-w-full object-contain"
        />

        <div className="pointer-events-none absolute bottom-3 right-3 flex flex-wrap gap-1.5">
          <span className="pj-tag">{formatMimeLabel(image.mimeType)}</span>
          {image.width && image.height && (
            <span className="pj-tag">
              {image.width}×{image.height}
            </span>
          )}
          <span className="pj-tag">{formatBytes(image.sizeBytes)}</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p
          className="folio-mono min-w-0 truncate text-xs uppercase"
          style={{ color: "var(--pk-soft)" }}
          title={image.name}
        >
          {image.name}
        </p>

        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={() => replaceInputRef.current?.click()}
            className="folio-mono inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.06em] transition-opacity hover:opacity-75 disabled:cursor-not-allowed disabled:opacity-35"
            style={{ color: "var(--pk-text)" }}
          >
            <RefreshCw className="h-3 w-3" />
            <span>Replace</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={onClear}
            aria-label="Remove image"
            className="folio-mono inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.06em] transition-opacity hover:opacity-75 disabled:cursor-not-allowed disabled:opacity-35"
            style={{ color: "var(--pk-soft)" }}
          >
            <Trash2 className="h-3 w-3" />
            <span>Clear</span>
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
