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
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <Navbar />

      <main className="flex-1">
        <Hero />

        {/* Two-panel conversion workspace */}
        <section
          aria-label="Conversion workspace"
          className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left panel: Input upload, preview, and conversion controls */}
            <div className="flex flex-col justify-between gap-5 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5 lg:col-span-5">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Input Image
                  </h2>
                  <span className="font-mono text-[11px] text-zinc-500">PNG · JPG · WebP</span>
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

            {/* Right panel: Isolated SVG preview, zoom, copy, download */}
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5 lg:col-span-7">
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
            className="mx-auto mt-8 flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8"
          >
            {/* Actual measured request telemetry (never fabricated) */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 px-4 py-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Generation Duration</span>
                </div>
                <p className="mt-1 font-mono text-sm font-medium text-zinc-100">
                  {measuredDurationMs !== null ? formatDurationMs(measuredDurationMs) : "—"}
                </p>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 px-4 py-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>SVG Output Size</span>
                </div>
                <p className="mt-1 font-mono text-sm font-medium text-zinc-100">
                  {formatBytes(
                    metrics?.svgByteSize ?? new TextEncoder().encode(svgSource).byteLength
                  )}
                </p>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 px-4 py-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <Layers className="h-3.5 w-3.5" />
                  <span>ZeroGPU Takes</span>
                </div>
                <p className="mt-1 font-mono text-sm font-medium text-zinc-100">
                  {metrics?.takes ? `${metrics.takes}` : "1"}
                  {metrics?.tokensGenerated
                    ? ` · ${metrics.tokensGenerated.toLocaleString()} tok`
                    : ""}
                </p>
              </div>

              <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 px-4 py-3">
                <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <Cpu className="h-3.5 w-3.5" />
                  <span>Peak GPU VRAM</span>
                </div>
                <p className="mt-1 font-mono text-sm font-medium text-zinc-100">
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
