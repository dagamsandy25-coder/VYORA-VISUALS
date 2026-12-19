import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Download,
  Lock,
  QrCode,
  Share2,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-luxury-black text-luxury-ivory">
      <header className="sticky top-0 z-40 border-b border-luxury-gold/15 bg-luxury-black/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <BrandLogo />
          <nav className="flex items-center gap-3">
            <Button variant="ghost" asChild>
              <Link href="/login">Photographer Sign In</Link>
            </Button>
            <Button asChild>
              <Link href="/register">
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-luxury-gold/15">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(201,162,77,0.18),_transparent_60%)]" />
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8 lg:py-28">
            <div className="space-y-7 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-luxury-gold/30 bg-luxury-gold/10 px-4 py-1.5 text-xs uppercase tracking-[0.2em] text-luxury-gold-light">
                <Sparkles className="h-3.5 w-3.5" />
                Luxury Event &amp; Wedding Delivery
              </div>
              <h1 className="font-serif text-4xl font-semibold leading-[1.08] tracking-tight text-luxury-ivory sm:text-6xl">
                Deliver Every Wedding Moment Through{" "}
                <span className="luxury-gradient-text">One Timeless QR</span>
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-stone-300 sm:text-lg">
                Upload hundreds of wedding photographs in batches, generate print-ready
                luxury QR posters, and give guests instant mobile access—with zero
                sign-ups, optional PIN security, and original-resolution downloads.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <Button size="lg" asChild>
                  <Link href="/register">
                    Launch Photographer Studio
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  <Link href="/dashboard">Open Dashboard</Link>
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-6 border-t border-white/10 pt-8 text-sm">
                <div>
                  <p className="font-serif text-2xl font-semibold text-luxury-gold-light">
                    Zero Friction
                  </p>
                  <p className="mt-1 text-stone-400">No guest login required</p>
                </div>
                <div>
                  <p className="font-serif text-2xl font-semibold text-luxury-gold-light">
                    Original + WebP
                  </p>
                  <p className="mt-1 text-stone-400">Fast thumbs &amp; full files</p>
                </div>
                <div>
                  <p className="font-serif text-2xl font-semibold text-luxury-gold-light">
                    Private Vault
                  </p>
                  <p className="mt-1 text-stone-400">PIN, expiry &amp; token revoke</p>
                </div>
              </div>
            </div>

            {/* Luxury QR Experience Showcase Card */}
            <div className="lg:col-span-5">
              <div className="luxury-card relative rounded-2xl p-8 text-center shadow-2xl shadow-black/60">
                <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-luxury-gold/40 bg-luxury-gold/10 text-luxury-gold">
                  <QrCode className="h-6 w-6" />
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-luxury-gold">
                  SANDY PHOTO SHARE
                </p>
                <h2 className="mt-2 font-serif text-2xl font-semibold text-luxury-ivory">
                  SCAN TO VIEW WEDDING PHOTOS
                </h2>
                <div className="mx-auto my-6 flex h-44 w-44 items-center justify-center rounded-xl bg-white p-4 shadow-inner">
                  <div className="grid h-full w-full grid-cols-5 grid-rows-5 gap-1.5">
                    {Array.from({ length: 25 }).map((_, idx) => (
                      <div
                        key={idx}
                        className={
                          [0, 1, 2, 4, 5, 10, 12, 14, 18, 20, 22, 23, 24].includes(
                            idx
                          )
                            ? "rounded-[2px] bg-luxury-black"
                            : "rounded-[2px] bg-luxury-black/15"
                        }
                      />
                    ))}
                  </div>
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-luxury-ivory">
                  YOUR MEMORIES. YOUR MOMENTS.
                </p>
                <p className="mt-1 font-serif text-sm italic text-luxury-gold-light">
                  CAPTURED WITH LOVE.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mb-12 max-w-2xl">
            <p className="text-xs uppercase tracking-[0.24em] text-luxury-gold">
              Engineered for Studios &amp; Guests
            </p>
            <h2 className="mt-2 font-serif text-3xl font-semibold text-luxury-ivory sm:text-4xl">
              Built for high-volume weddings and instant smartphone sharing.
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: UploadCloud,
                title: "Direct-to-Storage Batch Uploads",
                desc: "Drag and drop hundreds of photos with SHA-256 duplicate protection, per-file progress, pause/resume, and automatic retry.",
              },
              {
                icon: QrCode,
                title: "Permanent Event QR Posters",
                desc: "Export PNG, SVG, and printable luxury PDF posters. Add more photos anytime—your event QR never changes unless you revoke it.",
              },
              {
                icon: Lock,
                title: "Private Buckets & PIN Protection",
                desc: "Cryptographic 256-bit share tokens, scrypt-hashed PINs, HttpOnly guest sessions, expiry dates, and instant link revocation.",
              },
              {
                icon: Camera,
                title: "Orientation-Safe WebP Pipeline",
                desc: "Automatic server-side thumbnail & preview generation with Sharp preserving EXIF orientation, color profiles, and untouched originals.",
              },
              {
                icon: Download,
                title: "Single & Multi-Photo ZIP Downloads",
                desc: "Guests download originals, optimized previews, or batch ZIP archives streamed safely without overloading memory.",
              },
              {
                icon: Share2,
                title: "WhatsApp & Native Mobile Share",
                desc: "Mobile-first gallery crafted for iPhone Safari and Android Chrome with full-screen lightbox and one-tap sharing.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="luxury-card rounded-xl p-6 transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-luxury-gold/30 bg-luxury-gold/10 text-luxury-gold">
                  <item.icon className="h-5 w-5" />
                </div>
                <h3 className="font-serif text-xl font-semibold text-luxury-ivory">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-400">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-luxury-gold/15 bg-luxury-charcoal/50">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-stone-400 sm:flex-row sm:px-6 lg:px-8">
          <p>SANDY PHOTO SHARE — The Ultimate Photo Gallery &amp; QR Sharing Experience.</p>
          <div className="flex gap-6">
            <Link href="/login" className="hover:text-luxury-gold">
              Studio Login
            </Link>
            <Link href="/register" className="hover:text-luxury-gold">
              Create Studio Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
