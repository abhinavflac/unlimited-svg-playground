"use client";

import { PixelArrow } from "@/app/components/BrandIcons";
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

        {/* Open two-column editorial workspace sitting directly on the pinned grid */}
        <section
          aria-label="Conversion workspace"
          className="mx-auto w-full max-w-[1440px]"
          style={{ paddingInline: "var(--page-x)" }}
        >
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left column: Input stage + controls */}
            <div className="flex flex-col gap-5 lg:col-span-5">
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

              <div className="flex items-start gap-2.5 pt-1">
                <span className="mt-1 flex-none" style={{ color: "var(--pk-text)" }}>
                  <PixelArrow size={16} />
                </span>
                <div>
                  <h2 className="folio-display text-lg leading-tight" style={{ color: "var(--pk-text)" }}>
                    Input image
                  </h2>
                  <p
                    className="folio-mono mt-1 text-[11px] uppercase"
                    style={{ color: "var(--pk-soft)" }}
                  >
                    Alpha flattened to white, padded to 2048×2048
                  </p>
                </div>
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

            {/* Right column: Isolated vector output stage */}
            <div className="lg:col-span-7">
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

        {/* Results section rendered only after an actual completed conversion */}
        {phase === "completed" && svgSource && svgPreviewUrl && image && (
          <section
            aria-label="Conversion results"
            className="mx-auto mt-20 flex w-full max-w-[1440px] flex-col gap-14"
            style={{ paddingInline: "var(--page-x)" }}
          >
            {/* Quiet mono telemetry line measured from the actual request */}
            <div
              className="folio-mono flex flex-wrap items-center gap-x-8 gap-y-2 text-xs uppercase tracking-[0.05em]"
              style={{ color: "var(--pk-soft)" }}
            >
              <span>
                Duration{" "}
                <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                  {measuredDurationMs !== null ? formatDurationMs(measuredDurationMs) : "—"}
                </strong>
              </span>
              <span>
                Output{" "}
                <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                  {formatBytes(
                    metrics?.svgByteSize ?? new TextEncoder().encode(svgSource).byteLength
                  )}
                </strong>
              </span>
              {metrics?.tokensGenerated ? (
                <span>
                  Tokens{" "}
                  <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                    {metrics.tokensGenerated.toLocaleString()}
                  </strong>
                </span>
              ) : null}
              {metrics?.peakVramMb ? (
                <span>
                  Peak VRAM{" "}
                  <strong className="font-normal" style={{ color: "var(--pk-text)" }}>
                    {(metrics.peakVramMb / 1024).toFixed(2)} GB
                  </strong>
                </span>
              ) : null}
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
