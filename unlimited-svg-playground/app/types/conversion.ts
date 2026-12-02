export type DecodingPresetId = "accurate" | "balanced" | "natural";

export interface DecodingPreset {
  id: DecodingPresetId;
  label: string;
  temperature: number;
  description: string;
}

export const DECODING_PRESETS: readonly DecodingPreset[] = [
  {
    id: "accurate",
    label: "Accurate",
    temperature: 0.0,
    description: "Greedy decoding (T=0.0) for diagrams, logos, icons, and CAD",
  },
  {
    id: "balanced",
    label: "Balanced",
    temperature: 0.3,
    description: "Low-variance sampling (T=0.3) for illustrations and graphics",
  },
  {
    id: "natural",
    label: "Natural",
    temperature: 0.6,
    description: "Higher-variance sampling (T=0.6) for photos and natural scenes",
  },
] as const;

export interface UploadedImageFile {
  file: File;
  previewUrl: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  width: number | null;
  height: number | null;
}

export type BackendJobStatus =
  | "queued"
  | "uploading"
  | "generating"
  | "continuing"
  | "sanitizing"
  | "completed"
  | "failed"
  | "cancelled";

export interface GenerationMetrics {
  durationMs: number;
  takes: number;
  tokensGenerated: number;
  peakVramMb: number | null;
  gpuName: string | null;
  svgByteSize: number;
  sanitizedElementsRemoved: number;
}

export interface ConvertStartResponse {
  jobId: string;
  status: BackendJobStatus;
  phaseMessage: string;
  inputImage: {
    format: string;
    mimeType: string;
    width: number;
    height: number;
    byteSize: number;
  };
}

export interface JobPollResponse {
  jobId: string;
  status: BackendJobStatus;
  phaseMessage: string;
  take: number;
  tokensGenerated: number;
  svg: string | null;
  metrics: GenerationMetrics | null;
  error: string | null;
  errorCode: string | null;
  partialDelta?: string | null;
  partialLength?: number;
}

export type ExperimentHealthState = "operational" | "degraded" | "unconfigured" | "unreachable";

export interface ExperimentStatusResponse {
  status: ExperimentHealthState;
  inferenceReady: boolean;
  model: string;
  activeJobs?: number;
  maxConcurrentJobs?: number;
  message: string;
}
