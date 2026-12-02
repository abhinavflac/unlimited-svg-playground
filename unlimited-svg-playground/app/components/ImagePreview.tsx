"use client";

import { formatBytes } from "@/app/lib/format";
import type { UploadedImageFile } from "@/app/types/conversion";

interface ImagePreviewProps {
  image: UploadedImageFile;
}

function formatMimeLabel(mime: string): string {
  if (mime === "image/png") return "PNG";
  if (mime === "image/jpeg") return "JPEG";
  if (mime === "image/webp") return "WEBP";
  return mime.toUpperCase();
}

export function ImagePreview({ image }: ImagePreviewProps) {
  return (
    <div className="workspace-frame">
      <div className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.previewUrl}
          alt="Uploaded input preview"
          className="max-h-full max-w-full object-contain"
        />
      </div>

      <div className="flex items-center justify-between gap-3 px-3 pb-3">
        <span
          className="folio-mono min-w-0 truncate text-[10px] uppercase tracking-[0.06em]"
          style={{ color: "var(--pk-soft)" }}
          title={image.name}
        >
          {image.name}
        </span>

        <div className="flex flex-none items-center gap-1.5">
          <span className="pj-tag">{formatMimeLabel(image.mimeType)}</span>
          {image.width && image.height ? (
            <span className="pj-tag">
              {image.width}×{image.height}
            </span>
          ) : null}
          <span className="pj-tag">{formatBytes(image.sizeBytes)}</span>
        </div>
      </div>
    </div>
  );
}
