import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as convertPost } from "@/app/api/convert/route";
import { GET as jobGet } from "@/app/api/jobs/[jobId]/route";
import { resetMemoryRateLimitsForTesting } from "@/app/lib/rateLimit";

function makeValidPngBytes(width = 64, height = 64): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(32));
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  buf.set([0x00, 0x00, 0x00, 0x0d], 8);
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

describe("Next.js Server API routes", () => {
  afterEach(() => {
    resetMemoryRateLimitsForTesting();
    vi.restoreAllMocks();
    delete process.env.FASTAPI_BACKEND_URL;
    delete process.env.BACKEND_API_KEY;
    delete process.env.RATE_LIMIT_IP_MAX_REQUESTS;
  });

  it("rejects non-image uploads disguised with image/png MIME header", async () => {
    process.env.FASTAPI_BACKEND_URL = "http://127.0.0.1:8000";
    process.env.BACKEND_API_KEY = "unit-test-key";

    const form = new FormData();
    form.append(
      "file",
      new Blob(["<svg><script>alert(1)</script></svg>"], { type: "image/png" }),
      "sneaky.png"
    );

    const req = new NextRequest("http://localhost:3000/api/convert", {
      method: "POST",
      body: form,
    });

    const res = await convertPost(req);
    expect(res.status).toBe(415);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/Unsupported image format/i);
  });

  it("enforces per-IP rate limits with 429 and Retry-After", async () => {
    process.env.FASTAPI_BACKEND_URL = "http://127.0.0.1:8000";
    process.env.BACKEND_API_KEY = "unit-test-key";
    process.env.RATE_LIMIT_IP_MAX_REQUESTS = "1";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          job_id: "a".repeat(32),
          status: "queued",
          phase_message: "Queued",
          input_image: {
            format: "PNG",
            mime_type: "image/png",
            width: 64,
            height: 64,
            byte_size: 32,
          },
        }),
        { status: 202, headers: { "Content-Type": "application/json" } }
      )
    );

    const makeReq = () => {
      const form = new FormData();
      form.append("file", new Blob([makeValidPngBytes()], { type: "image/png" }), "ok.png");
      return new NextRequest("http://localhost:3000/api/convert", { method: "POST", body: form });
    };

    const first = await convertPost(makeReq());
    expect(first.status).toBe(202);

    const second = await convertPost(makeReq());
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBeTruthy();
  });

  it("sanitizes completed SVG payloads on GET /api/jobs/[jobId] as defense-in-depth", async () => {
    process.env.FASTAPI_BACKEND_URL = "http://127.0.0.1:8000";
    process.env.BACKEND_API_KEY = "unit-test-key";

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          job_id: "b".repeat(32),
          status: "completed",
          phase_message: "Done",
          take: 1,
          tokens_generated: 42,
          svg: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>x()</script><circle cx="10" cy="10" r="5" fill="#3b82f6"/></svg>',
          metrics: {
            duration_ms: 4200,
            takes: 1,
            tokens_generated: 42,
            peak_vram_mb: 11800,
            gpu_name: "NVIDIA H200",
            svg_byte_size: 100,
            sanitized_elements_removed: 0,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const req = new NextRequest(`http://localhost:3000/api/jobs/${"b".repeat(32)}`);
    const res = await jobGet(req, { params: Promise.resolve({ jobId: "b".repeat(32) }) });
    expect(res.status).toBe(200);

    const body = (await res.json()) as { svg: string; metrics: { sanitizedElementsRemoved: number } };
    expect(body.svg.toLowerCase()).not.toContain("<script");
    expect(body.svg.toLowerCase()).not.toContain("onload");
    expect(body.svg).toContain("<circle");
    expect(body.metrics.sanitizedElementsRemoved).toBeGreaterThanOrEqual(2);
  });

  it("rejects malformed jobId strings", async () => {
    const req = new NextRequest("http://localhost:3000/api/jobs/../../etc/passwd");
    const res = await jobGet(req, { params: Promise.resolve({ jobId: "../bad" }) });
    expect(res.status).toBe(400);
  });
});
