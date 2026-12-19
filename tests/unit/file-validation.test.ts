import { describe, expect, it } from "vitest";
import { detectImageSignature } from "@/lib/uploads/file-validation";

describe("Magic-byte Image & RAW Validation", () => {
  it("accepts valid JPEG header bytes", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const res = detectImageSignature(jpeg, "wedding.jpg");
    expect(res).toEqual({ valid: true, kind: "image", mimeType: "image/jpeg" });
  });

  it("accepts valid PNG header bytes", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const res = detectImageSignature(png, "portrait.png");
    expect(res).toEqual({ valid: true, kind: "image", mimeType: "image/png" });
  });

  it("accepts valid WebP RIFF header bytes", () => {
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const res = detectImageSignature(webp, "hero.webp");
    expect(res).toEqual({ valid: true, kind: "image", mimeType: "image/webp" });
  });

  it("accepts camera RAW archive headers without treating them as browser images", () => {
    const nef = new Uint8Array([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 0, 0, 0, 0, 0]);
    const res = detectImageSignature(nef, "DSC_1024.NEF");
    expect(res).toEqual({ valid: true, kind: "raw_archive", extension: ".nef" });
  });

  it("rejects spoofed files pretending to be JPEG via filename extension", () => {
    const scriptBytes = new TextEncoder().encode("#!/bin/sh\nrm -rf /\n");
    const res = detectImageSignature(scriptBytes, "malicious.jpg");
    expect(res.valid).toBe(false);
  });
});
