import { NextRequest, NextResponse } from "next/server";
import { BackendRequestError, callBackend } from "@/app/lib/backendClient";
import {
  ImageValidationError,
  MAX_UPLOAD_BYTES,
  validateRasterImageBytes,
} from "@/app/lib/imageValidation";
import { enforceGenerationRateLimits } from "@/app/lib/rateLimit";
import type { ConvertStartResponse } from "@/app/types/conversion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface BackendJobCreatePayload {
  job_id: string;
  status: ConvertStartResponse["status"];
  phase_message: string;
  input_image: {
    format: string;
    mime_type: string;
    width: number;
    height: number;
    byte_size: number;
  };
}

function parseTemperature(raw: FormDataEntryValue | null): number {
  if (typeof raw !== "string" || !raw.trim()) return 0.0;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return 0.0;
  return Math.max(0.0, Math.min(0.8, Math.round(parsed * 100) / 100));
}

export async function POST(request: NextRequest) {
  try {
    // 1. Early Content-Length guard (allow slight multipart framing overhead)
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const contentLength = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES + 256 * 1024) {
        return NextResponse.json(
          { error: "Uploaded file exceeds the 10 MB size limit." },
          { status: 413 }
        );
      }
    }

    // 2. Enforce per-IP burst, per-IP daily, and global daily quotas
    const limit = await enforceGenerationRateLimits(request);
    if (!limit.allowed) {
      const retryAfter = String(limit.retryAfterSeconds ?? 60);
      const message =
        limit.reason === "global_daily_quota"
          ? "The daily community GPU quota has been reached. Please check back tomorrow."
          : "Rate limit exceeded. Please wait before starting another conversion.";
      return NextResponse.json(
        { error: message, code: limit.reason },
        {
          status: 429,
          headers: { "Retry-After": retryAfter, "Cache-Control": "no-store" },
        }
      );
    }

    // 3. Parse multipart upload and strictly validate actual image bytes
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Expected multipart form data containing an image file." },
        { status: 400 }
      );
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof Blob)) {
      return NextResponse.json({ error: "No image file provided." }, { status: 400 });
    }

    if (fileEntry.size === 0) {
      return NextResponse.json({ error: "Uploaded file is empty." }, { status: 400 });
    }

    if (fileEntry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Image exceeds the 10 MB maximum upload size." },
        { status: 413 }
      );
    }

    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    const validated = validateRasterImageBytes(bytes);
    const temperature = parseTemperature(formData.get("temperature"));

    // 4. Forward validated binary payload with synthetic safe filename to FastAPI backend
    const outboundForm = new FormData();
    const safeExt = validated.format === "JPEG" ? "jpg" : validated.format.toLowerCase();
    outboundForm.append(
      "file",
      new Blob([bytes], { type: validated.mimeType }),
      `upload.${safeExt}`
    );
    outboundForm.append("temperature", String(temperature));

    const backendResp = await callBackend("/api/v1/jobs", {
      method: "POST",
      body: outboundForm,
    });

    if (!backendResp.ok) {
      const upstreamText = await backendResp.text().catch(() => "");
      console.error("[api/convert] FastAPI rejected upload:", backendResp.status, upstreamText.slice(0, 300));

      if (backendResp.status === 413 || backendResp.status === 415 || backendResp.status === 400) {
        return NextResponse.json(
          { error: "The uploaded image did not pass server validation." },
          { status: backendResp.status }
        );
      }
      if (backendResp.status === 429) {
        return NextResponse.json(
          { error: "The inference queue is currently busy. Please retry shortly." },
          { status: 429 }
        );
      }
      if (backendResp.status === 503) {
        return NextResponse.json(
          { error: "The inference service is not configured or temporarily offline." },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: "Could not submit conversion job. Please try again." },
        { status: 502 }
      );
    }

    const payload = (await backendResp.json()) as BackendJobCreatePayload;
    const response: ConvertStartResponse = {
      jobId: payload.job_id,
      status: payload.status,
      phaseMessage: payload.phase_message,
      inputImage: {
        format: payload.input_image.format,
        mimeType: payload.input_image.mime_type,
        width: payload.input_image.width,
        height: payload.input_image.height,
        byteSize: payload.input_image.byte_size,
      },
    };

    return NextResponse.json(response, {
      status: 202,
      headers: {
        "Cache-Control": "no-store",
        ...(limit.remainingIpWindow !== undefined
          ? { "X-RateLimit-Remaining": String(limit.remainingIpWindow) }
          : {}),
      },
    });
  } catch (err) {
    if (err instanceof ImageValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    if (err instanceof BackendRequestError) {
      console.error("[api/convert] BackendRequestError:", err.message);
      return NextResponse.json({ error: err.publicMessage }, { status: err.statusCode });
    }
    console.error("[api/convert] Unexpected error:", err);
    return NextResponse.json(
      { error: "An unexpected server error occurred while starting conversion." },
      { status: 500 }
    );
  }
}
