import { describe, expect, it } from "vitest";
import {
  generateQrPngBuffer,
  generateQrPosterPdf,
  generateQrSvgString,
} from "@/lib/qr/generator";

describe("QR Code & Printable Poster Generator", () => {
  const galleryUrl = "https://sandyphotoshare.example.com/g/abc123tokenXYZ987654321";

  it("generates a high-resolution PNG QR code", async () => {
    const png = await generateQrPngBuffer(galleryUrl, 512);
    // PNG signature check
    expect(png[0]).toBe(0x89);
    expect(png[1]).toBe(0x50);
    expect(png[2]).toBe(0x4e);
    expect(png[3]).toBe(0x47);
    expect(png.byteLength).toBeGreaterThan(1000);
  });

  it("generates a crisp vector SVG QR code", async () => {
    const svg = await generateQrSvgString(galleryUrl);
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");
    expect(svg.toLowerCase()).toContain("#09090b");
  });

  it("generates a printable A4 luxury PDF poster", async () => {
    const pdfBytes = await generateQrPosterPdf({
      galleryUrl,
      eventTitle: "Udaipur Palace Wedding",
      brideName: "Aaradhya",
      groomName: "Vikram",
      eventDate: "2026-12-20",
      venue: "Taj Lake Palace",
    });

    const header = Buffer.from(pdfBytes.slice(0, 5)).toString("utf8");
    expect(header).toBe("%PDF-");
    expect(pdfBytes.byteLength).toBeGreaterThan(5000);
  });
});
