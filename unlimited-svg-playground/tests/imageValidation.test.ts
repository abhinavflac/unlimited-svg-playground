import { describe, expect, it } from "vitest";
import {
  ImageValidationError,
  MAX_UPLOAD_BYTES,
  validateRasterImageBytes,
} from "@/app/lib/imageValidation";

function makePngHeader(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(32);
  // PNG signature
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  // IHDR length = 13
  buf.set([0x00, 0x00, 0x00, 0x0d], 8);
  // "IHDR"
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(buf.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

function makeJpegHeader(width: number, height: number): Uint8Array {
  // SOI + APP0 (empty) + SOF0 with width/height
  const buf = new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, // APP0 length 4
    0xff, 0xc0, 0x00, 0x0b, // SOF0 length 11
    0x08, // precision
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
  return buf;
}

function makeWebpVp8xHeader(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(32);
  // RIFF....WEBPVP8X
  const enc = new TextEncoder();
  buf.set(enc.encode("RIFF"), 0);
  buf.set(enc.encode("WEBP"), 8);
  buf.set(enc.encode("VP8X"), 12);
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  buf[24] = wMinus1 & 0xff;
  buf[25] = (wMinus1 >> 8) & 0xff;
  buf[26] = (wMinus1 >> 16) & 0xff;
  buf[27] = hMinus1 & 0xff;
  buf[28] = (hMinus1 >> 8) & 0xff;
  buf[29] = (hMinus1 >> 16) & 0xff;
  return buf;
}

describe("validateRasterImageBytes", () => {
  it("validates PNG, JPEG, and WebP from raw magic bytes and parses dimensions", () => {
    const png = validateRasterImageBytes(makePngHeader(512, 256));
    expect(png).toMatchObject({ format: "PNG", mimeType: "image/png", width: 512, height: 256 });

    const jpg = validateRasterImageBytes(makeJpegHeader(1024, 768));
    expect(jpg).toMatchObject({ format: "JPEG", mimeType: "image/jpeg", width: 1024, height: 768 });

    const webp = validateRasterImageBytes(makeWebpVp8xHeader(640, 480));
    expect(webp).toMatchObject({ format: "WEBP", mimeType: "image/webp", width: 640, height: 480 });
  });

  it("rejects spoofed SVG/HTML payloads", () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(() => validateRasterImageBytes(html)).toThrowError(ImageValidationError);

    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    expect(() => validateRasterImageBytes(svg)).toThrowError(/Unsupported image format/);
  });

  it("rejects files over 10 MB", () => {
    const oversized = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    oversized.set(makePngHeader(128, 128), 0);
    expect(() => validateRasterImageBytes(oversized)).toThrowError(/10 MB/);
  });

  it("rejects dimensions below 16px, above 8192px, or above 36 megapixels", () => {
    expect(() => validateRasterImageBytes(makePngHeader(8, 8))).toThrowError(/at least 16x16/);
    expect(() => validateRasterImageBytes(makePngHeader(9000, 100))).toThrowError(/8192x8192/);
    expect(() => validateRasterImageBytes(makePngHeader(7000, 7000))).toThrowError(/36-megapixel/);
  });
});
