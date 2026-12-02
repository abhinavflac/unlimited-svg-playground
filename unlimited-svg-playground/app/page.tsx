"use client";

import { useCallback, useState } from "react";
import { Check, Copy, RefreshCw, Trash2, WrapText } from "lucide-react";
import { ComparisonViewer } from "@/app/components/ComparisonViewer";
import { DownloadButton } from "@/app/components/DownloadButton";
import { Footer } from "@/app/components/Footer";
import { GenerationButton } from "@/app/components/GenerationButton";
import { Hero } from "@/app/components/Hero";
import { ImagePreview } from "@/app/components/ImagePreview";
import { Navbar } from "@/app/components/Navbar";
import { PanelAction } from "@/app/components/PanelAction";
import { SVGCodeViewer } from "@/app/components/SVGCodeViewer";
import { SVGPreview } from "@/app/components/SVGPreview";
import { UploadZone } from "@/app/components/UploadZone";
import { WorkspacePanel } from "@/app/components/WorkspacePanel";
import { useSvgConversion } from "@/app/hooks/useSvgConversion";
import { formatBytes, formatDurationMs } from "@/app/lib/format";

export default function PlaygroundPage() {
  const {
    image,
    uploadError,
    preset,
    phase,
    statusMessage,
    elapsedMs,
    take,
    tokensGenerated,
    svgSource,
    svgPreviewUrl,
    liveSource,
    metrics,
    requestDurationMs,
    errorMessage,
    selectFile,
    clearImage,
    setPreset,
    startConversion,
    cancelConversion,
  } = useSvgConversion();

  const [wrapLines, setWrapLines] = useState(true);
  const [copied, setCopied] = useState(false);

  const isBusy = phase === "submitting" || phase === "processing";
  const resolvedDurationMs = metrics?.durationMs ?? requestDurationMs;
  const streamingSource = !svgSource && liveSource.includes("<svg");
  const codeSource = svgSource ?? (streamingSource ? liveSource : null);
  const svgByteSize = svgSource
    ? (metrics?.svgByteSize ?? new TextEncoder().encode(svgSource).byteLength)
    : null;

  const copySource = useCallback(async () => {
    if (!svgSource) return;
    try {
      await navigator.clipboard.writeText(svgSource);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  }, [svgSource]);

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      <main className="flex-1">
        <Hero />

        <section
          aria-label="Conversion workspace"
          className="mx-auto w-full max-w-[1440px]"
          style={{ paddingInline: "var(--page-x)" }}
        >
          <div className="pt-1">
            <GenerationButton
              preset={preset}
              onPresetChange={setPreset}
              onConvert={() => void startConversion()}
              onCancel={() => void cancelConversion()}
              canConvert={Boolean(image)}
              isBusy={isBusy}
            />
          </div>

          <div className="workspace-grid mt-8">
            <WorkspacePanel
              index="01"
              title="Original image"
              actions={
                image ? (
                  <>
                    <PanelAction
                      onClick={() => {
                        const input = document.createElement("input");
                        input.type = "file";
                        input.accept = "image/png,image/jpeg,image/webp";
                        input.onchange = () => {
                          const file = input.files?.[0];
                          if (file) selectFile(file);
                        };
                        input.click();
                      }}
                      disabled={isBusy}
                      title="Replace image"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Replace</span>
                    </PanelAction>
                    <PanelAction onClick={clearImage} disabled={isBusy} title="Remove image">
                      <Trash2 className="h-3 w-3" />
                      <span>Clear</span>
                    </PanelAction>
                  </>
                ) : null
              }
            >
              {image ? (
                <ImagePreview image={image} />
              ) : (
                <div className="workspace-frame">
                  <UploadZone onFileSelected={selectFile} error={uploadError} disabled={isBusy} />
                </div>
              )}
            </WorkspacePanel>

            <WorkspacePanel
              index="02"
              title="Image → SVG"
              actions={
                svgSource ? (
                  <DownloadButton svgSource={svgSource} sourceFilename={image?.name} variant="ghost" />
                ) : null
              }
            >
              <SVGPreview
                phase={phase}
                statusMessage={statusMessage}
                elapsedMs={elapsedMs}
                take={take}
                tokensGenerated={tokensGenerated}
                svgPreviewUrl={svgPreviewUrl}
                liveSource={liveSource}
                errorMessage={errorMessage}
                onRetry={() => void startConversion()}
              />
            </WorkspacePanel>

            <WorkspacePanel
              index="03"
              title="SVG source"
              actions={
                svgSource ? (
                  <>
                    <PanelAction
                      onClick={() => setWrapLines((v) => !v)}
                      active={wrapLines}
                      title="Toggle line wrapping"
                    >
                      <WrapText className="h-3 w-3" />
                      <span>Wrap</span>
                    </PanelAction>
                    <PanelAction onClick={() => void copySource()} title="Copy SVG source">
                      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </PanelAction>
                  </>
                ) : streamingSource ? (
                  <span
                    className="folio-mono inline-flex items-center gap-1.5 px-2 py-1 text-[10px] uppercase tracking-[0.06em]"
                    style={{ color: "var(--pk-soft)" }}
                  >
                    <span
                      className="inline-block h-1.5 w-1.5 animate-pulse"
                      style={{ backgroundColor: "var(--pk-accent)" }}
                    />
                    <span>Streaming</span>
                  </span>
                ) : null
              }
            >
              <SVGCodeViewer
                svgSource={codeSource}
                wrapLines={wrapLines}
                streaming={streamingSource}
                emptyMessage="Editable markup, generated token by token"
              />
            </WorkspacePanel>
          </div>

          <div
            className="folio-mono mt-5 flex flex-wrap items-center gap-x-7 gap-y-1 text-[10px] uppercase tracking-[0.06em]"
            style={{ color: "var(--pk-muted)" }}
          >
            <span>
              Elapsed{" "}
              <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                {formatDurationMs(elapsedMs)}
              </strong>
            </span>
            <span>
              Duration{" "}
              <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                {resolvedDurationMs !== null ? formatDurationMs(resolvedDurationMs) : "—"}
              </strong>
            </span>
            <span>
              Take{" "}
              <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                {take > 0 ? take : "—"}
              </strong>
            </span>
            <span>
              Tokens{" "}
              <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                {tokensGenerated > 0 ? tokensGenerated.toLocaleString() : "—"}
              </strong>
            </span>
            <span>
              Output{" "}
              <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                {svgByteSize !== null ? formatBytes(svgByteSize) : "—"}
              </strong>
            </span>
            {metrics?.peakVramMb ? (
              <span>
                VRAM{" "}
                <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                  {(metrics.peakVramMb / 1024).toFixed(2)} GB
                </strong>
              </span>
            ) : null}
          </div>
        </section>

        {phase === "completed" && svgPreviewUrl && image && (
          <section
            aria-label="Comparison"
            className="mx-auto mt-20 w-full max-w-[1440px]"
            style={{ paddingInline: "var(--page-x)" }}
          >
            <ComparisonViewer originalUrl={image.previewUrl} svgPreviewUrl={svgPreviewUrl} />
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
