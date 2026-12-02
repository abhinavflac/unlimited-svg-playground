"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { withBasePath } from "@/app/lib/basePath";
import {
  DECODING_PRESETS,
  type BackendJobStatus,
  type ConvertStartResponse,
  type DecodingPresetId,
  type GenerationMetrics,
  type JobPollResponse,
  type UploadedImageFile,
} from "@/app/types/conversion";

const CLIENT_MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_CLIENT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export type PlaygroundPhase = "idle" | "submitting" | "processing" | "completed" | "error";

export interface UseSvgConversionState {
  image: UploadedImageFile | null;
  uploadError: string | null;
  preset: DecodingPresetId;
  phase: PlaygroundPhase;
  backendStatus: BackendJobStatus | null;
  statusMessage: string;
  elapsedMs: number;
  take: number;
  tokensGenerated: number;
  svgSource: string | null;
  svgPreviewUrl: string | null;
  liveSource: string;
  metrics: GenerationMetrics | null;
  requestDurationMs: number | null;
  errorMessage: string | null;
  selectFile: (file: File) => void;
  clearImage: () => void;
  setPreset: (preset: DecodingPresetId) => void;
  startConversion: () => Promise<void>;
  cancelConversion: () => Promise<void>;
}

export function useSvgConversion(): UseSvgConversionState {
  const [image, setImage] = useState<UploadedImageFile | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [preset, setPreset] = useState<DecodingPresetId>("accurate");

  const [phase, setPhase] = useState<PlaygroundPhase>("idle");
  const [backendStatus, setBackendStatus] = useState<BackendJobStatus | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [take, setTake] = useState<number>(0);
  const [tokensGenerated, setTokensGenerated] = useState<number>(0);

  const [svgSource, setSvgSource] = useState<string | null>(null);
  const [svgPreviewUrl, setSvgPreviewUrl] = useState<string | null>(null);
  const [liveSource, setLiveSource] = useState<string>("");
  const [metrics, setMetrics] = useState<GenerationMetrics | null>(null);
  const [requestDurationMs, setRequestDurationMs] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeJobIdRef = useRef<string | null>(null);
  const pollingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clockTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const requestStartRef = useRef<number>(0);
  const imageUrlRef = useRef<string | null>(null);
  const svgUrlRef = useRef<string | null>(null);
  const liveSourceRef = useRef<string>("");
  const liveCursorRef = useRef<number>(0);

  const stopTimers = useCallback(() => {
    if (pollingTimerRef.current) {
      clearTimeout(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
    if (clockTimerRef.current) {
      clearInterval(clockTimerRef.current);
      clockTimerRef.current = null;
    }
  }, []);

  const revokeSvgUrl = useCallback(() => {
    if (svgUrlRef.current) {
      URL.revokeObjectURL(svgUrlRef.current);
      svgUrlRef.current = null;
    }
    setSvgPreviewUrl(null);
  }, []);

  const resetGeneration = useCallback(() => {
    stopTimers();
    activeJobIdRef.current = null;
    liveSourceRef.current = "";
    liveCursorRef.current = 0;
    setLiveSource("");
    setPhase("idle");
    setBackendStatus(null);
    setStatusMessage("");
    setElapsedMs(0);
    setTake(0);
    setTokensGenerated(0);
    setSvgSource(null);
    revokeSvgUrl();
    setMetrics(null);
    setRequestDurationMs(null);
    setErrorMessage(null);
  }, [revokeSvgUrl, stopTimers]);

  useEffect(() => {
    return () => {
      stopTimers();
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
      if (svgUrlRef.current) URL.revokeObjectURL(svgUrlRef.current);
    };
  }, [stopTimers]);

  const selectFile = useCallback(
    (file: File) => {
      setUploadError(null);

      if (file.size === 0) {
        setUploadError("The selected file is empty.");
        return;
      }
      if (file.size > CLIENT_MAX_BYTES) {
        setUploadError("File exceeds the 10 MB maximum upload size.");
        return;
      }
      if (file.type && !ALLOWED_CLIENT_TYPES.has(file.type)) {
        setUploadError("Unsupported format. Please select a PNG, JPEG, or WebP image.");
        return;
      }

      const previewUrl = URL.createObjectURL(file);
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
      }
      imageUrlRef.current = previewUrl;

      resetGeneration();

      const nextImage: UploadedImageFile = {
        file,
        previewUrl,
        name: file.name || "image",
        sizeBytes: file.size,
        mimeType: file.type || "image/png",
        width: null,
        height: null,
      };
      setImage(nextImage);

      const probe = new Image();
      probe.onload = () => {
        setImage((prev) =>
          prev && prev.previewUrl === previewUrl
            ? { ...prev, width: probe.naturalWidth, height: probe.naturalHeight }
            : prev
        );
      };
      probe.onerror = () => {
        setUploadError("Browser could not preview this image. Verify it is a valid PNG, JPEG, or WebP.");
      };
      probe.src = previewUrl;
    },
    [resetGeneration]
  );

  const clearImage = useCallback(() => {
    if (activeJobIdRef.current) {
      const idToCancel = activeJobIdRef.current;
      void fetch(withBasePath(`/api/jobs/${idToCancel}`), { method: "DELETE" }).catch(() => {});
    }
    resetGeneration();
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }
    setImage(null);
    setUploadError(null);
  }, [resetGeneration]);

  const cancelConversion = useCallback(async () => {
    const jobId = activeJobIdRef.current;
    stopTimers();
    activeJobIdRef.current = null;

    if (jobId) {
      try {
        await fetch(withBasePath(`/api/jobs/${jobId}`), { method: "DELETE" });
      } catch {
        // Best-effort cancellation
      }
    }

    setPhase("idle");
    setBackendStatus("cancelled");
    setStatusMessage("Conversion cancelled.");
  }, [stopTimers]);

  const startConversion = useCallback(async () => {
    if (!image) return;
    if (phase === "submitting" || phase === "processing") return;

    resetGeneration();
    setPhase("submitting");
    setStatusMessage("Validating and uploading image...");

    const startedAt = performance.now();
    requestStartRef.current = startedAt;
    clockTimerRef.current = setInterval(() => {
      setElapsedMs(Math.max(0, Math.round(performance.now() - requestStartRef.current)));
    }, 200);

    const presetObj = DECODING_PRESETS.find((p) => p.id === preset) ?? DECODING_PRESETS[0];
    const formData = new FormData();
    formData.append("file", image.file);
    formData.append("temperature", String(presetObj.temperature));

    try {
      const resp = await fetch(withBasePath("/api/convert"), {
        method: "POST",
        body: formData,
      });

      const body = (await resp.json().catch(() => ({}))) as Partial<ConvertStartResponse> & {
        error?: string;
      };

      if (!resp.ok || !body.jobId) {
        stopTimers();
        setPhase("error");
        setErrorMessage(body.error ?? "Conversion request failed. Please try again.");
        setStatusMessage("");
        return;
      }

      const jobId = body.jobId;
      activeJobIdRef.current = jobId;
      setPhase("processing");
      setBackendStatus(body.status ?? "queued");
      setStatusMessage(body.phaseMessage ?? "Queued for ZeroGPU inference...");

      let consecutiveErrors = 0;

      const poll = async () => {
        if (activeJobIdRef.current !== jobId) return;

        try {
          const pollResp = await fetch(
            withBasePath(`/api/jobs/${jobId}?since=${liveCursorRef.current}`),
            {
              method: "GET",
              cache: "no-store",
            }
          );

          if (!pollResp.ok) {
            const errBody = (await pollResp.json().catch(() => ({}))) as { error?: string };
            if (pollResp.status === 404 || pollResp.status === 400) {
              stopTimers();
              activeJobIdRef.current = null;
              setPhase("error");
              setErrorMessage(errBody.error ?? "Conversion job expired.");
              return;
            }
            throw new Error(errBody.error ?? `HTTP ${pollResp.status}`);
          }

          consecutiveErrors = 0;
          const data = (await pollResp.json()) as JobPollResponse;
          if (activeJobIdRef.current !== jobId) return;

          setBackendStatus(data.status);
          setStatusMessage(data.phaseMessage);
          setTake(data.take);
          setTokensGenerated(data.tokensGenerated);

          const partialLength = data.partialLength ?? 0;
          if (partialLength < liveCursorRef.current) {
            // Worker restarted the partial stream; start over so the preview stays coherent.
            liveSourceRef.current = "";
            liveCursorRef.current = 0;
          }
          if (data.partialDelta) {
            liveSourceRef.current += data.partialDelta;
            liveCursorRef.current = partialLength || liveSourceRef.current.length;
            setLiveSource(liveSourceRef.current);
          }

          if (data.status === "completed" && data.svg) {
            stopTimers();
            activeJobIdRef.current = null;
            const totalDuration = Math.max(1, Math.round(performance.now() - requestStartRef.current));
            setElapsedMs(totalDuration);
            setRequestDurationMs(totalDuration);

            // Render generated SVG strictly inside an isolated image context (blob URL),
            // never through dangerouslySetInnerHTML.
            revokeSvgUrl();
            const blob = new Blob([data.svg], { type: "image/svg+xml;charset=utf-8" });
            const blobUrl = URL.createObjectURL(blob);
            svgUrlRef.current = blobUrl;

            setSvgSource(data.svg);
            setSvgPreviewUrl(blobUrl);
            setMetrics(data.metrics);
            liveSourceRef.current = "";
            liveCursorRef.current = 0;
            setLiveSource("");
            setPhase("completed");
            return;
          }

          if (data.status === "failed" || data.status === "cancelled") {
            stopTimers();
            activeJobIdRef.current = null;
            setPhase(data.status === "cancelled" ? "idle" : "error");
            setErrorMessage(
              data.status === "cancelled"
                ? null
                : (data.error ?? "SVG generation failed. Please try another image.")
            );
            return;
          }

          // Poll fast enough that partial tokens feel live.
          pollingTimerRef.current = setTimeout(() => void poll(), 700);
        } catch {
          consecutiveErrors += 1;
          if (consecutiveErrors >= 5) {
            stopTimers();
            activeJobIdRef.current = null;
            setPhase("error");
            setErrorMessage("Lost connection while checking conversion status. Please retry.");
            return;
          }
          pollingTimerRef.current = setTimeout(() => void poll(), 2500);
        }
      };

      pollingTimerRef.current = setTimeout(() => void poll(), 1000);
    } catch {
      stopTimers();
      setPhase("error");
      setErrorMessage("Network error submitting conversion request. Check your connection.");
    }
  }, [image, phase, preset, resetGeneration, revokeSvgUrl, stopTimers]);

  return {
    image,
    uploadError,
    preset,
    phase,
    backendStatus,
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
  };
}
