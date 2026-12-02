import { NextRequest, NextResponse } from "next/server";
import { BackendRequestError, callBackend } from "@/app/lib/backendClient";
import { SvgSanitizationError, sanitizeSvgXml } from "@/app/lib/svgSanitizer";
import type { BackendJobStatus, JobPollResponse } from "@/app/types/conversion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const JOB_ID_RE = /^[a-f0-9]{32}$/;

interface BackendJobRecord {
  job_id: string;
  status: BackendJobStatus;
  phase_message: string;
  take?: number;
  tokens_generated?: number;
  svg?: string | null;
  error_code?: string | null;
  error_message?: string | null;
  partial_delta?: string | null;
  partial_length?: number;
  metrics?: {
    duration_ms: number;
    takes: number;
    tokens_generated: number;
    peak_vram_mb?: number | null;
    gpu_name?: string | null;
    svg_byte_size?: number | null;
    sanitized_elements_removed?: number;
  } | null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  if (!JOB_ID_RE.test(jobId)) {
    return NextResponse.json({ error: "Invalid job identifier." }, { status: 400 });
  }

  const sinceParam = request.nextUrl.searchParams.get("since");
  const since = sinceParam && /^\d+$/.test(sinceParam) ? sinceParam : "0";

  try {
    const backendResp = await callBackend(`/api/v1/jobs/${jobId}?since=${since}`, {
      method: "GET",
    });
    if (backendResp.status === 404) {
      return NextResponse.json({ error: "Conversion job not found or expired." }, { status: 404 });
    }
    if (!backendResp.ok) {
      console.error("[api/jobs] Backend poll failed:", backendResp.status);
      return NextResponse.json(
        { error: "Unable to fetch conversion status right now." },
        { status: 502 }
      );
    }

    const record = (await backendResp.json()) as BackendJobRecord;
    let safeSvg: string | null = null;
    let extraRemoved = 0;

    if (record.status === "completed" && record.svg) {
      try {
        // Defense-in-depth: re-parse and sanitize SVG XML at the Next.js boundary too
        const sanitized = sanitizeSvgXml(record.svg);
        safeSvg = sanitized.svg;
        extraRemoved = sanitized.removedItems;
      } catch (err) {
        if (err instanceof SvgSanitizationError) {
          console.error("[api/jobs] Defense-in-depth SVG sanitization failed:", err.message);
        } else {
          console.error("[api/jobs] Unexpected SVG sanitization error:", err);
        }
        return NextResponse.json(
          {
            jobId: record.job_id,
            status: "failed",
            phaseMessage: "Generated output failed SVG security validation.",
            take: record.take ?? 0,
            tokensGenerated: record.tokens_generated ?? 0,
            svg: null,
            metrics: null,
            error: "The generated SVG did not pass XML safety verification. Please try again.",
            errorCode: "svg_sanitization_failed",
          } satisfies JobPollResponse,
          { status: 200, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    const response: JobPollResponse = {
      jobId: record.job_id,
      status: record.status,
      phaseMessage: record.phase_message,
      take: record.take ?? 0,
      tokensGenerated: record.tokens_generated ?? 0,
      svg: safeSvg,
      metrics: record.metrics
        ? {
            durationMs: record.metrics.duration_ms,
            takes: record.metrics.takes,
            tokensGenerated: record.metrics.tokens_generated,
            peakVramMb: record.metrics.peak_vram_mb ?? null,
            gpuName: record.metrics.gpu_name ?? null,
            svgByteSize: safeSvg
              ? new TextEncoder().encode(safeSvg).byteLength
              : (record.metrics.svg_byte_size ?? 0),
            sanitizedElementsRemoved:
              (record.metrics.sanitized_elements_removed ?? 0) + extraRemoved,
          }
        : null,
      error: record.error_message ?? null,
      errorCode: record.error_code ?? null,
      partialDelta: typeof record.partial_delta === "string" ? record.partial_delta : null,
      partialLength:
        typeof record.partial_length === "number" ? record.partial_length : undefined,
    };

    return NextResponse.json(response, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof BackendRequestError) {
      console.error("[api/jobs] BackendRequestError:", err.message);
      return NextResponse.json({ error: err.publicMessage }, { status: err.statusCode });
    }
    console.error("[api/jobs] Unexpected poll error:", err);
    return NextResponse.json(
      { error: "Unable to retrieve conversion status." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  if (!JOB_ID_RE.test(jobId)) {
    return NextResponse.json({ error: "Invalid job identifier." }, { status: 400 });
  }

  try {
    const backendResp = await callBackend(`/api/v1/jobs/${jobId}`, { method: "DELETE" });
    if (backendResp.status === 404) {
      return NextResponse.json({ jobId, cancelled: false }, { status: 404 });
    }
    if (!backendResp.ok) {
      return NextResponse.json({ error: "Could not cancel conversion job." }, { status: 502 });
    }
    return NextResponse.json({ jobId, cancelled: true }, { status: 200 });
  } catch (err) {
    if (err instanceof BackendRequestError) {
      return NextResponse.json({ error: err.publicMessage }, { status: err.statusCode });
    }
    return NextResponse.json({ error: "Could not cancel conversion job." }, { status: 500 });
  }
}
