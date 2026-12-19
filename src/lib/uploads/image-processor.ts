import "server-only";
import sharp from "sharp";
import {
  detectImageSignature,
  MAX_IMAGE_DIMENSION,
  MIN_IMAGE_DIMENSION,
} from "@/lib/uploads/file-validation";

export interface ProcessedImageResult {
  width: number;
  height: number;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  thumbnailBuffer: Buffer;
  previewBuffer: Buffer;
}

/**
 * Validates raw file bytes, normalizes EXIF orientation, preserves ICC color profile,
 * and generates WebP gallery thumbnail + high-resolution viewing preview.
 * Original file is never modified or overwritten.
 */
export async function processImageBuffer(
  originalBuffer: Buffer,
  filename: string
): Promise<ProcessedImageResult> {
  const detected = detectImageSignature(
    new Uint8Array(originalBuffer.subarray(0, 64)),
    filename
  );

  if (!detected.valid) {
    throw new Error(detected.reason);
  }

  if (detected.kind !== "image") {
    throw new Error("RAW archives should not be rasterized as browser previews.");
  }

  const basePipeline = sharp(originalBuffer, {
    failOn: "error",
    limitInputPixels: MAX_IMAGE_DIMENSION * MAX_IMAGE_DIMENSION,
  });

  const metadata = await basePipeline.metadata();
  const rawWidth = metadata.width ?? 0;
  const rawHeight = metadata.height ?? 0;

  if (
    rawWidth < MIN_IMAGE_DIMENSION ||
    rawHeight < MIN_IMAGE_DIMENSION ||
    rawWidth > MAX_IMAGE_DIMENSION ||
    rawHeight > MAX_IMAGE_DIMENSION
  ) {
    throw new Error(
      `Image dimensions (${rawWidth}x${rawHeight}) are outside allowed bounds.`
    );
  }

  // Account for EXIF orientation 5-8 swapping width/height after .rotate()
  const swapsAxes =
    typeof metadata.orientation === "number" && metadata.orientation >= 5;
  const normalizedWidth = swapsAxes ? rawHeight : rawWidth;
  const normalizedHeight = swapsAxes ? rawWidth : rawHeight;

  // Generate 480px WebP thumbnail while preserving orientation and color profile
  const thumbnailBuffer = await sharp(originalBuffer)
    .rotate()
    .keepIccProfile()
    .resize({
      width: 480,
      height: 480,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 80, effort: 4 })
    .toBuffer();

  // Generate 1920px WebP viewing preview
  const previewBuffer = await sharp(originalBuffer)
    .rotate()
    .keepIccProfile()
    .resize({
      width: 1920,
      height: 1920,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 86, effort: 4 })
    .toBuffer();

  return {
    width: normalizedWidth,
    height: normalizedHeight,
    mimeType: detected.mimeType,
    thumbnailBuffer,
    previewBuffer,
  };
}
