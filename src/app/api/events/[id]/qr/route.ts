import { NextRequest, NextResponse } from "next/server";
import { authorizeEventAccess } from "@/lib/auth/guards";
import {
  generateQrPngBuffer,
  generateQrPosterPdf,
  generateQrSvgString,
} from "@/lib/qr/generator";
import { getGalleryUrl, sanitizeFilename } from "@/lib/utils";
import { logError } from "@/lib/security/logger";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor", "viewer"]);
  if (!auth.ok) return auth.response;

  const format = request.nextUrl.searchParams.get("format") || "png";
  const download = request.nextUrl.searchParams.get("download") === "1";

  const event = auth.context.event;
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    `${request.nextUrl.protocol}//${request.nextUrl.host}`;
  const galleryUrl = getGalleryUrl(event.share_token, appUrl);
  const baseFilename = sanitizeFilename(
    `${event.bride_name}-${event.groom_name}-qr`
  ).replace(/\s+/g, "-");

  try {
    if (format === "svg") {
      const svg = await generateQrSvgString(galleryUrl);
      return new NextResponse(svg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-store",
          ...(download
            ? {
                "Content-Disposition": `attachment; filename="${baseFilename}.svg"`,
              }
            : {}),
        },
      });
    }

    if (format === "pdf") {
      const pdfBytes = await generateQrPosterPdf({
        galleryUrl,
        eventTitle: event.title,
        brideName: event.bride_name,
        groomName: event.groom_name,
        eventDate: event.event_date,
        venue: event.venue,
      });

      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Cache-Control": "no-store",
          "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${baseFilename}-poster.pdf"`,
        },
      });
    }

    const pngBuffer = await generateQrPngBuffer(galleryUrl, 1024);
    return new NextResponse(new Uint8Array(pngBuffer), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        ...(download
          ? {
              "Content-Disposition": `attachment; filename="${baseFilename}.png"`,
            }
          : {}),
      },
    });
  } catch (error) {
    logError("qr_generation_failed", error, { eventId: id, format });
    return NextResponse.json(
      { error: "Unable to generate QR code." },
      { status: 500 }
    );
  }
}
