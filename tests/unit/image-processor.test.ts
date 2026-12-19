import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { processImageBuffer } from "@/lib/uploads/image-processor";

describe("Sharp Image Processing Pipeline", () => {
  it("generates WebP thumbnail and viewing preview while preserving dimensions", async () => {
    const sourceJpeg = await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 3,
        background: { r: 201, g: 162, b: 77 },
      },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    const result = await processImageBuffer(sourceJpeg, "ceremony.jpg");

    expect(result.width).toBe(1200);
    expect(result.height).toBe(800);
    expect(result.mimeType).toBe("image/jpeg");

    const thumbMeta = await sharp(result.thumbnailBuffer).metadata();
    expect(thumbMeta.format).toBe("webp");
    expect(thumbMeta.width).toBe(480);

    const previewMeta = await sharp(result.previewBuffer).metadata();
    expect(previewMeta.format).toBe("webp");
    expect(previewMeta.width).toBe(1200);
  });

  it("rejects images smaller than minimum safe dimensions", async () => {
    const tinyPng = await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();

    await expect(processImageBuffer(tinyPng, "tiny.png")).rejects.toThrow(
      /outside allowed bounds/i
    );
  });
});
