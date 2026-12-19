import QRCode from "qrcode";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatEventDate } from "@/lib/utils";

export interface QrPosterData {
  galleryUrl: string;
  eventTitle: string;
  brideName: string;
  groomName: string;
  eventDate?: string | null;
  venue?: string | null;
}

/**
 * Generates a high-resolution PNG QR code buffer with a generous 4-module white quiet zone.
 */
export async function generateQrPngBuffer(
  url: string,
  width = 1024
): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: "png",
    width,
    margin: 4,
    errorCorrectionLevel: "H",
    color: {
      dark: "#09090B",
      light: "#FFFFFF",
    },
  });
}

/**
 * Generates a crisp vector SVG QR code with a generous 4-module white quiet zone.
 */
export async function generateQrSvgString(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    margin: 4,
    errorCorrectionLevel: "H",
    color: {
      dark: "#09090B",
      light: "#FFFFFF",
    },
  });
}

/**
 * Generates a print-ready A4 luxury black & warm gold PDF poster featuring the event QR code.
 */
export async function generateQrPosterPdf(
  data: QrPosterData
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  // A4 portrait in points (595.28 x 841.89)
  const page = pdfDoc.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();

  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const serifRegular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const sansRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const luxuryBlack = rgb(0.035, 0.035, 0.043);
  const luxuryCharcoal = rgb(0.09, 0.09, 0.11);
  const warmGold = rgb(0.788, 0.635, 0.302);
  const ivory = rgb(0.98, 0.973, 0.96);
  const mutedLight = rgb(0.72, 0.69, 0.64);
  const white = rgb(1, 1, 1);

  // Full luxury dark background
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: luxuryBlack,
  });

  // Outer & inner warm gold editorial borders
  page.drawRectangle({
    x: 28,
    y: 28,
    width: width - 56,
    height: height - 56,
    borderColor: warmGold,
    borderWidth: 1.5,
  });
  page.drawRectangle({
    x: 36,
    y: 36,
    width: width - 72,
    height: height - 72,
    borderColor: rgb(0.55, 0.44, 0.21),
    borderWidth: 0.6,
  });

  const drawCenteredText = (
    text: string,
    y: number,
    font: typeof serifBold,
    size: number,
    color: ReturnType<typeof rgb>
  ) => {
    const textWidth = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: (width - textWidth) / 2,
      y,
      size,
      font,
      color,
    });
  };

  // Brand header
  drawCenteredText("SANDY PHOTO SHARE", height - 92, sansBold, 14, warmGold);

  // Decorative gold rule
  page.drawLine({
    start: { x: width / 2 - 55, y: height - 108 },
    end: { x: width / 2 + 55, y: height - 108 },
    thickness: 1,
    color: warmGold,
  });

  // Primary prompt headline
  drawCenteredText(
    "SCAN TO VIEW WEDDING PHOTOS",
    height - 144,
    sansBold,
    18,
    ivory
  );

  // Couple names
  const coupleLine = `${data.brideName}  &  ${data.groomName}`;
  drawCenteredText(coupleLine, height - 202, serifBold, 30, ivory);

  // Event title & details
  drawCenteredText(data.eventTitle, height - 234, serifRegular, 15, warmGold);
  const detailsParts = [
    data.eventDate ? formatEventDate(data.eventDate) : null,
    data.venue || null,
  ].filter(Boolean);
  if (detailsParts.length > 0) {
    drawCenteredText(
      detailsParts.join("  •  "),
      height - 258,
      sansRegular,
      10.5,
      mutedLight
    );
  }

  // White card pedestal with generous quiet zone for rock-solid phone scanning
  const qrPngBytes = await generateQrPngBuffer(data.galleryUrl, 900);
  const qrImage = await pdfDoc.embedPng(qrPngBytes);

  const cardSize = 310;
  const cardX = (width - cardSize) / 2;
  const cardY = 235;

  page.drawRectangle({
    x: cardX - 10,
    y: cardY - 10,
    width: cardSize + 20,
    height: cardSize + 20,
    color: luxuryCharcoal,
    borderColor: warmGold,
    borderWidth: 1.2,
  });

  page.drawRectangle({
    x: cardX,
    y: cardY,
    width: cardSize,
    height: cardSize,
    color: white,
  });

  const qrSize = 274;
  page.drawImage(qrImage, {
    x: (width - qrSize) / 2,
    y: cardY + (cardSize - qrSize) / 2,
    width: qrSize,
    height: qrSize,
  });

  // Footer taglines required by specification
  drawCenteredText(
    "YOUR MEMORIES. YOUR MOMENTS.",
    172,
    sansBold,
    13,
    ivory
  );
  drawCenteredText("CAPTURED WITH LOVE.", 146, serifRegular, 15, warmGold);

  // Subtle helper text
  drawCenteredText(
    "Point your smartphone camera at the code above — no app or account required.",
    92,
    sansRegular,
    9.5,
    mutedLight
  );

  return pdfDoc.save();
}
