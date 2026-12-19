import Link from "next/link";
import { Camera } from "lucide-react";

export function BrandLogo({
  href = "/",
  compact = false,
}: {
  href?: string;
  compact?: boolean;
}) {
  return (
    <Link href={href} className="inline-flex items-center gap-3 group">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-luxury-gold/40 bg-luxury-charcoal text-luxury-gold transition-colors group-hover:border-luxury-gold group-hover:bg-luxury-gold/10">
        <Camera className="h-5 w-5" />
      </div>
      <div className="flex flex-col">
        <span className="font-serif text-lg font-semibold tracking-[0.16em] text-luxury-ivory sm:text-xl">
          SANDY PHOTO SHARE
        </span>
        {!compact && (
          <span className="text-[10px] uppercase tracking-[0.22em] text-luxury-gold/90">
            The Ultimate Photo Gallery & QR Sharing Experience
          </span>
        )}
      </div>
    </Link>
  );
}
