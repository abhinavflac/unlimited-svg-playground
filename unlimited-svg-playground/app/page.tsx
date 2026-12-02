"use client";

import { Clock, Cpu, FileCode2, Layers } from "lucide-react";
import { ComparisonViewer } from "@/app/components/ComparisonViewer";
import { Footer } from "@/app/components/Footer";
import { GenerationButton } from "@/app/components/GenerationButton";
import { Hero } from "@/app/components/Hero";
import { ImagePreview } from "@/app/components/ImagePreview";
import { Navbar } from "@/app/components/Navbar";
import { SVGCodeViewer } from "@/app/components/SVGCodeViewer";
import { SVGPreview } from "@/app/components/SVGPreview";
import { UploadZone } from "@/app/components/UploadZone";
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
    metrics,
    requestDurationMs,
    errorMessage,
    selectFile,
    clearImage,
    setPreset,
    startConversion,
    cancelConversion,
  } = useSvgConversion();

  const isBusy = phase === "submitting" || phase === "processing";
  const measuredDurationMs = metrics?.durationMs ?? requestDurationMs;

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      <main className="flex-1">
        <Hero />

        {/* Two-panel architectural workspace */}
        <section
          aria-label="Conversion workspace"
          className="mx-auto w-full max-w-[1440px]"
          style={{ paddingInline: "var(--page-x)" }}
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left panel: Input upload, preview, and conversion controls */}
            <div className="folio-card flex flex-col justify-between gap-6 p-5 sm:p-6 lg:col-span-5">
              <div className="flex flex-col gap-4">
                <div
                  className="flex items-center justify-between border-b pb-3.5"
                  style={{ borderColor: "var(--pk-line)" }}
                >
                  <div className="flex items-center gap-2">
                    <span className="folio-square" />
                    <h2
                      className="folio-mono text-[11px] uppercase tracking-[0.08em]"
                      style={{ color: "var(--pk-text)" }}
                    >
                      01 / Input Image
                    </h2>
                  </div>
                  <span
                    className="folio-mono text-[11px] uppercase tracking-[0.06em]"
                    style={{ color: "var(--pk-muted)" }}
                  >
                    PNG · JPG · WEBP
                  </span>
                </div>

                {image ? (
                  <ImagePreview
                    image={image}
                    onReplace={selectFile}
                    onClear={clearImage}
                    disabled={isBusy}
                  />
                ) : (
                  <UploadZone
                    onFileSelected={selectFile}
                    error={uploadError}
                    disabled={isBusy}
                  />
                )}
              </div>

              <GenerationButton
                preset={preset}
                onPresetChange={setPreset}
                onConvert={() => void startConversion()}
                onCancel={() => void cancelConversion()}
                canConvert={Boolean(image)}
                isBusy={isBusy}
              />
            </div>

            {/* Right panel: Highlighted vector output preview */}
            <div className="folio-card folio-card--accent p-5 sm:p-6 lg:col-span-7">
              <SVGPreview
                phase={phase}
                statusMessage={statusMessage}
                elapsedMs={elapsedMs}
                take={take}
                tokensGenerated={tokensGenerated}
                svgSource={svgSource}
                svgPreviewUrl={svgPreviewUrl}
                sourceFilename={image?.name}
                errorMessage={errorMessage}
                onRetry={() => void startConversion()}
              />
            </div>
          </div>
        </section>

        {/* Results section rendered only after an actual completed generation */}
        {phase === "completed" && svgSource && svgPreviewUrl && image && (
          <section
            aria-label="Conversion results"
            className="mx-auto mt-8 flex w-full max-w-[1440px] flex-col gap-5"
            style={{ paddingInline: "var(--page-x)" }}
          >
            {/* Actual measured request telemetry (never fabricated) */}
            <div
              className="grid grid-cols-2 border sm:grid-cols-4"
              style={{ borderColor: "var(--pk-line)", backgroundColor: "var(--pk-card)" }}
            >
              <div className="border-b border-r p-4 sm:border-b-0" style={{ borderColor: "var(--pk-line)" }}>
                <div
                  className="folio-mono flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--pk-soft)" }}
                >
                  <Clock className="h-3.5 w-3.5" style={{ color: "var(--pk-accent-ink)" }} />
                  <span>Generation Duration</span>
                </div>
                <p
                  className="folio-display mt-1.5 text-xl tracking-[-0.02em]"
                  style={{ color: "var(--pk-text)" }}
                >
                  {measuredDurationMs !== null ? formatDurationMs(measuredDurationMs) : "—"}
                </p>
              </div>

              <div className="border-b p-4 sm:border-b-0 sm:border-r" style={{ borderColor: "var(--pk-line)" }}>
                <div
                  className="folio-mono flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--pk-soft)" }}
                >
                  <FileCode2 className="h-3.5 w-3.5" style={{ color: "var(--pk-accent-ink)" }} />
                  <span>SVG Output Size</span>
                </div>
                <p
                  className="folio-display mt-1.5 text-xl tracking-[-0.02em]"
                  style={{ color: "var(--pk-text)" }}
                >
                  {formatBytes(
                    metrics?.svgByteSize ?? new TextEncoder().encode(svgSource).byteLength
                  )}
                </p>
              </div>

              <div className="border-r p-4" style={{ borderColor: "var(--pk-line)" }}>
                <div
                  className="folio-mono flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--pk-soft)" }}
                >
                  <Layers className="h-3.5 w-3.5" style={{ color: "var(--pk-accent-ink)" }} />
                  <span>GPU Takes</span>
                </div>
                <p
                  className="folio-display mt-1.5 text-xl tracking-[-0.02em]"
                  style={{ color: "var(--pk-text)" }}
                >
                  {metrics?.takes ? `${metrics.takes}` : "1"}
                  {metrics?.tokensGenerated ? (
                    <span
                      className="folio-mono ml-2 text-xs"
                      style={{ color: "var(--pk-soft)" }}
                    >
                      {metrics.tokensGenerated.toLocaleString()} tok
                    </span>
                  ) : null}
                </p>
              </div>

              <div className="p-4">
                <div
                  className="folio-mono flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--pk-soft)" }}
                >
                  <Cpu className="h-3.5 w-3.5" style={{ color: "var(--pk-accent-ink)" }} />
                  <span>Peak GPU VRAM</span>
                </div>
                <p
                  className="folio-display mt-1.5 text-xl tracking-[-0.02em]"
                  style={{ color: "var(--pk-text)" }}
                >
                  {metrics?.peakVramMb
                    ? `${(metrics.peakVramMb / 1024).toFixed(2)} GB`
                    : "Not reported"}
                </p>
              </div>
            </div>

            <ComparisonViewer originalUrl={image.previewUrl} svgPreviewUrl={svgPreviewUrl} />

            <SVGCodeViewer svgSource={svgSource} />
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
