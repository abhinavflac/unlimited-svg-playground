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
  if (mime === "image/webp") return "WebP";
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
      <div className="relative flex h-[280px] items-center justify-center overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950 p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.previewUrl}
          alt="Uploaded input preview"
          className="max-h-full max-w-full object-contain"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800/80 bg-zinc-950/70 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-zinc-200" title={image.name}>
            {image.name}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
            {formatMimeLabel(image.mimeType)}
            {image.width && image.height ? ` · ${image.width}×${image.height}px` : ""}
            {` · ${formatBytes(image.sizeBytes)}`}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => replaceInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Replace</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={onClear}
            aria-label="Remove image"
            className="inline-flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 transition-colors hover:border-red-900/60 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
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
