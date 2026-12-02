import { NextResponse } from "next/server";
import { BackendRequestError, callBackend, isBackendConfigured } from "@/app/lib/backendClient";
import type { ExperimentStatusResponse } from "@/app/types/conversion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface BackendStatusPayload {
  status?: "operational" | "degraded" | "unconfigured";
  inference_ready?: boolean;
  model?: string;
  active_jobs?: number;
  max_concurrent_jobs?: number;
  detail?: string;
}

export async function GET(): Promise<NextResponse<ExperimentStatusResponse>> {
  if (!isBackendConfigured()) {
    return NextResponse.json(
      {
        status: "unconfigured",
        inferenceReady: false,
        model: "baidu/Unlimited-SVG",
        message: "Inference backend credentials are not configured.",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const resp = await callBackend("/api/v1/status", { method: "GET" });
    if (!resp.ok) {
      console.error("[api/status] FastAPI backend status returned HTTP", resp.status);
      return NextResponse.json(
        {
          status: "degraded",
          inferenceReady: false,
          model: "baidu/Unlimited-SVG",
          message: "Inference backend is currently unavailable.",
        },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = (await resp.json()) as BackendStatusPayload;
    const status = data.status ?? "degraded";
    const inferenceReady = Boolean(data.inference_ready);

    return NextResponse.json(
      {
        status,
        inferenceReady,
        model: data.model ?? "baidu/Unlimited-SVG",
        activeJobs: typeof data.active_jobs === "number" ? data.active_jobs : undefined,
        maxConcurrentJobs:
          typeof data.max_concurrent_jobs === "number" ? data.max_concurrent_jobs : undefined,
        message: inferenceReady
          ? "ZeroGPU inference ready"
          : status === "unconfigured"
            ? "Private Hugging Face Space not configured"
            : "Inference worker warming up or degraded",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof BackendRequestError) {
      console.error("[api/status] Backend error:", err.message);
    } else {
      console.error("[api/status] Unexpected error:", err);
    }
    return NextResponse.json(
      {
        status: "unreachable",
        inferenceReady: false,
        model: "baidu/Unlimited-SVG",
        message: "Cannot reach conversion backend.",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}
