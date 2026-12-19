import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "SANDY PHOTO SHARE — The Ultimate Photo Gallery & QR Sharing Experience",
    template: "%s | SANDY PHOTO SHARE",
  },
  description:
    "Luxury wedding and event photography delivery platform with instant QR code guest galleries, private PIN protection, and original-resolution downloads.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#09090B",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      style={
        {
          "--font-serif": '"Cormorant Garamond", "Didot", "Bodoni MT", "Times New Roman", Georgia, serif',
          "--font-sans": '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        } as React.CSSProperties
      }
    >
      <body className="min-h-screen bg-luxury-black text-luxury-ivory antialiased selection:bg-luxury-gold/30 selection:text-luxury-ivory">
        {children}
      </body>
    </html>
  );
}
