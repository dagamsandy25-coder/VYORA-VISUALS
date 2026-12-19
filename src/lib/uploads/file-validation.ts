export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const RAW_EXTENSIONS = new Set([
  ".cr2",
  ".cr3",
  ".nef",
  ".arw",
  ".dng",
  ".raf",
  ".orf",
  ".rw2",
  ".pef",
]);

export const MAX_IMAGE_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_IMAGE_DIMENSION = 20000;

export type DetectedFileKind =
  | { valid: true; kind: "image"; mimeType: "image/jpeg" | "image/png" | "image/webp" }
  | { valid: true; kind: "raw_archive"; extension: string }
  | { valid: false; reason: string };

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx < 0) return "";
  return filename.slice(idx).toLowerCase();
}

export function isRawFilename(filename: string): boolean {
  return RAW_EXTENSIONS.has(getFileExtension(filename));
}

/**
 * Inspects file header magic bytes to determine real format,
 * never trusting filename extensions or client-provided MIME types alone.
 */
export function detectImageSignature(
  bytes: Uint8Array,
  filename: string
): DetectedFileKind {
  if (bytes.length < 12) {
    return { valid: false, reason: "File is too small or empty." };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, kind: "image", mimeType: "image/jpeg" };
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
    return { valid: true, kind: "image", mimeType: "image/png" };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, kind: "image", mimeType: "image/webp" };
  }

  // Optional RAW camera archives (TIFF-based II*/MM* or ISO BMFF ftyp for CR3)
  const ext = getFileExtension(filename);
  if (RAW_EXTENSIONS.has(ext)) {
    const isTiffLE = bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00;
    const isTiffBE = bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a;
    const isIsoBmff =
      bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;

    if (isTiffLE || isTiffBE || isIsoBmff) {
      return { valid: true, kind: "raw_archive", extension: ext };
    }
    return {
      valid: false,
      reason: `RAW archive ${ext} failed binary header validation.`,
    };
  }

  return {
    valid: false,
    reason: "Unsupported or corrupted file. Accepted formats: JPEG, PNG, WebP, or camera RAW archives.",
  };
}
