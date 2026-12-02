"use client";

import { Download } from "lucide-react";
import { deriveSvgFilename } from "@/app/lib/format";

interface DownloadButtonProps {
  svgSource: string | null;
  sourceFilename?: string | null;
  disabled?: boolean;
}

export function DownloadButton({
  svgSource,
  sourceFilename,
  disabled = false,
}: DownloadButtonProps) {
  const handleDownload = () => {
    if (!svgSource) return;
    const blob = new Blob([svgSource], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = deriveSvgFilename(sourceFilename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={disabled || !svgSource}
      className="folio-mono inline-flex items-center gap-1.5 border px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
      style={{
        borderColor: "var(--pk-accent)",
        backgroundColor: "var(--pk-accent)",
        color: "var(--pk-accent-fg)",
      }}
    >
      <Download className="h-3.5 w-3.5" />
      <span>Download SVG</span>
    </button>
  );
}
