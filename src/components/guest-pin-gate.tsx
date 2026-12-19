"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatEventDate } from "@/lib/utils";

export function GuestPinGate({
  token,
  eventTitle,
  brideName,
  groomName,
  eventDate,
  venue,
  coverUrl,
}: {
  token: string;
  eventTitle: string;
  brideName: string;
  groomName: string;
  eventDate: string | null;
  venue: string | null;
  coverUrl: string | null;
}) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch(`/api/gallery/${token}/verify-pin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Incorrect PIN.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while verifying PIN. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-luxury-black text-luxury-ivory">
      <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-4 py-10">
        <div className="mb-8">
          <BrandLogo compact />
        </div>

        <Card className="w-full overflow-hidden">
          {coverUrl && (
            <div className="relative h-48 w-full overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coverUrl}
                alt={eventTitle}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-luxury-black via-luxury-black/40 to-transparent" />
            </div>
          )}

          <CardContent className="space-y-6 p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-luxury-gold/40 bg-luxury-gold/10 text-luxury-gold">
              <Lock className="h-5 w-5" />
            </div>

            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-luxury-gold">
                Private Wedding Gallery
              </p>
              <h1 className="mt-2 font-serif text-3xl font-semibold text-luxury-ivory">
                {brideName} &amp; {groomName}
              </h1>
              <p className="mt-1 text-sm text-stone-300">{eventTitle}</p>
              <p className="mt-1 text-xs text-stone-400">
                {formatEventDate(eventDate)}
                {venue ? ` • ${venue}` : ""}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-left">
              <div>
                <label className="mb-1.5 block text-center text-xs font-medium uppercase tracking-wider text-stone-300">
                  Enter Event PIN
                </label>
                <Input
                  type="password"
                  inputMode="text"
                  autoComplete="one-time-code"
                  placeholder="Enter PIN from your invitation"
                  className="text-center text-base tracking-widest"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  required
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-center text-sm text-red-200"
                >
                  {error}
                </div>
              )}

              <Button type="submit" className="w-full" size="lg" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Unlocking Gallery...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Unlock Wedding Photos
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
