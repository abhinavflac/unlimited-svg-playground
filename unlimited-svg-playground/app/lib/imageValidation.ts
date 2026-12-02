export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_IMAGE_PIXELS = 36_000_000;

export type SupportedImageFormat = "PNG" | "JPEG" | "WEBP";

export interface ValidatedRasterImage {
  format: SupportedImageFormat;
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  width: number;
  height: number;
  byteSize: number;
}

export class ImageValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ImageValidationError";
    this.statusCode = statusCode;
  }
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) >>> 0) +
    ((bytes[offset + 2] << 8) >>> 0) +
    bytes[offset + 3]
  );
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

export function sniffImageFormat(
  bytes: Uint8Array
): { format: SupportedImageFormat; mimeType: "image/png" | "image/jpeg" | "image/webp" } {
  if (bytes.byteLength < 12) {
    throw new ImageValidationError("File is too small to be a valid image.", 400);
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { format: "PNG", mimeType: "image/png" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { format: "JPEG", mimeType: "image/jpeg" };
  }

  // WebP: RIFF....WEBP
  if (readAscii(bytes, 0, 4) === "RIFF" && readAscii(bytes, 8, 4) === "WEBP") {
    return { format: "WEBP", mimeType: "image/webp" };
  }

  throw new ImageValidationError(
    "Unsupported image format. Upload a valid PNG, JPEG, or WebP file.",
    415
  );
}

function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.byteLength < 24 || readAscii(bytes, 12, 4) !== "IHDR") {
    throw new ImageValidationError("Corrupted PNG header.", 400);
  }
  const width = readUint32BE(bytes, 16);
  const height = readUint32BE(bytes, 20);
  return { width, height };
}

function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  let offset = 2;
  const len = bytes.byteLength;

  while (offset + 4 <= len) {
    if (bytes[offset] !== 0xff) {
      throw new ImageValidationError("Corrupted JPEG marker structure.", 400);
    }
    while (offset < len && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= len) break;

    const marker = bytes[offset];
    offset += 1;

    // Standalone markers without length payload
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      continue;
    }
    if (marker === 0xda) {
      // Start of Scan reached before SOF
      break;
    }
    if (offset + 2 > len) {
      throw new ImageValidationError("Truncated JPEG segment.", 400);
    }
    const segmentLength = readUint16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > len) {
      throw new ImageValidationError("Invalid JPEG segment length.", 400);
    }

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof) {
      if (segmentLength < 7) {
        throw new ImageValidationError("Truncated JPEG SOF frame.", 400);
      }
      const height = readUint16BE(bytes, offset + 3);
      const width = readUint16BE(bytes, offset + 5);
      return { width, height };
    }

    offset += segmentLength;
  }

  throw new ImageValidationError("Could not read JPEG image dimensions.", 400);
}

function parseWebpDimensions(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.byteLength < 30) {
    throw new ImageValidationError("Corrupted WebP header.", 400);
  }
  const chunkHeader = readAscii(bytes, 12, 4);

  if (chunkHeader === "VP8X") {
    const width = readUint24LE(bytes, 24) + 1;
    const height = readUint24LE(bytes, 27) + 1;
    return { width, height };
  }

  if (chunkHeader === "VP8 ") {
    // Lossy VP8 bitstream signature at bytes 23..25: 9D 01 2A
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      throw new ImageValidationError("Corrupted lossy WebP frame.", 400);
    }
    const width = readUint16LE(bytes, 26) & 0x3fff;
    const height = readUint16LE(bytes, 28) & 0x3fff;
    return { width, height };
  }

  if (chunkHeader === "VP8L") {
    // Lossless VP8L signature byte 0x2F at offset 20
    if (bytes[20] !== 0x2f) {
      throw new ImageValidationError("Corrupted lossless WebP frame.", 400);
    }
    const b0 = bytes[21];
    const b1 = bytes[22];
    const b2 = bytes[23];
    const b3 = bytes[24];
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }

  throw new ImageValidationError("Unsupported WebP chunk format.", 400);
}

export function validateRasterImageBytes(bytes: Uint8Array): ValidatedRasterImage {
  if (bytes.byteLength === 0) {
    throw new ImageValidationError("No image data received.", 400);
  }
  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new ImageValidationError("Image exceeds the 10 MB maximum upload size.", 413);
  }

  const { format, mimeType } = sniffImageFormat(bytes);

  let dims: { width: number; height: number };
  if (format === "PNG") {
    dims = parsePngDimensions(bytes);
  } else if (format === "JPEG") {
    dims = parseJpegDimensions(bytes);
  } else {
    dims = parseWebpDimensions(bytes);
  }

  const { width, height } = dims;
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < MIN_IMAGE_DIMENSION ||
    height < MIN_IMAGE_DIMENSION
  ) {
    throw new ImageValidationError(
      `Image dimensions must be at least ${MIN_IMAGE_DIMENSION}x${MIN_IMAGE_DIMENSION} pixels.`,
      400
    );
  }

  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new ImageValidationError(
      `Image dimensions must not exceed ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} pixels.`,
      400
    );
  }

  if (width * height > MAX_IMAGE_PIXELS) {
    throw new ImageValidationError("Image resolution exceeds the 36-megapixel safety limit.", 413);
  }

  return {
    format,
    mimeType,
    width,
    height,
    byteSize: bytes.byteLength,
  };
}
