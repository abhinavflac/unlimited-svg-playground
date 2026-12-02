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
      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
    >
      <Download className="h-3.5 w-3.5" />
      <span>Download SVG</span>
    </button>
  );
}
