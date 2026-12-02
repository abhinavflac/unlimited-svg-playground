"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, ImagePlus } from "lucide-react";

interface UploadZoneProps {
  onFileSelected: (file: File) => void;
  error: string | null;
  disabled?: boolean;
}

export function UploadZone({ onFileSelected, error, disabled = false }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      if (disabled) return;
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const pastedFile = item.getAsFile();
          if (pastedFile) {
            onFileSelected(pastedFile);
            break;
          }
        }
      }
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [disabled, onFileSelected]);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || disabled) return;
    onFileSelected(files[0]);
  };

  return (
    <div className="flex flex-col gap-3">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="Upload raster image"
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`flex min-h-[280px] cursor-pointer flex-col items-center justify-center border border-dashed px-6 py-10 text-center transition-colors ${
          disabled ? "pointer-events-none opacity-50" : ""
        }`}
        style={{
          borderColor: dragging ? "var(--pk-accent)" : "var(--pk-line-strong)",
          backgroundColor: dragging ? "rgba(201, 253, 52, 0.06)" : "var(--pk-inset)",
        }}
      >
        <div
          className="mb-4 flex h-11 w-11 items-center justify-center border"
          style={{
            borderColor: dragging ? "var(--pk-accent)" : "var(--pk-line)",
            backgroundColor: dragging ? "var(--pk-accent)" : "var(--pk-weak-bg)",
            color: dragging ? "var(--pk-accent-fg)" : "var(--pk-text)",
          }}
        >
          <ImagePlus className="h-5 w-5" />
        </div>

        <p className="text-sm" style={{ color: "var(--pk-text)" }}>
          Drop an image here, paste, or click to select
        </p>
        <p
          className="folio-mono mt-2 text-[11px] uppercase tracking-[0.06em]"
          style={{ color: "var(--pk-soft)" }}
        >
          PNG · JPG · WEBP — MAX 10 MB — 2048² CANVAS
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="folio-mono flex items-start gap-2 border px-3 py-2.5 text-xs"
          style={{
            borderColor: "var(--pk-danger-border)",
            backgroundColor: "var(--pk-danger-bg)",
            color: "var(--pk-danger-text)",
          }}
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
