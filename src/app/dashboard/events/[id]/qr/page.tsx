"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatEventDate, getGalleryUrl } from "@/lib/utils";
import type { EventRecord } from "@/types/database";

export default function EventQrPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [event, setEvent] = useState<Omit<EventRecord, "pin_hash"> | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [cacheBust, setCacheBust] = useState(Date.now());

  useEffect(() => {
    fetch(`/api/events/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.event) setEvent(data.event);
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-stone-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-luxury-gold" />
        Generating QR studio...
      </div>
    );
  }

  if (!event) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-red-300">
          Event not found.
        </CardContent>
      </Card>
    );
  }

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const galleryUrl = getGalleryUrl(event.share_token, origin);

  async function copyUrl() {
    await navigator.clipboard.writeText(galleryUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRegenerate() {
    if (
      !window.confirm(
        "Regenerating the token immediately revokes all previously printed QR codes for this event. Proceed?"
      )
    ) {
      return;
    }
    setRegenerating(true);
    try {
      const res = await fetch(`/api/events/${id}/regenerate-token`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.event) {
        setEvent(data.event);
        setCacheBust(Date.now());
      }
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link href={`/dashboard/events/${id}`}>
              <ArrowLeft className="h-4 w-4" />
              Back to Event
            </Link>
          </Button>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-luxury-ivory">
            QR Code &amp; Printable Poster
          </h1>
          <p className="text-sm text-stone-400">
            Adding new photographs keeps this QR code unchanged.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/g/${event.share_token}`} target="_blank">
              <ExternalLink className="h-4 w-4" />
              Preview Guest Gallery
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Luxury Printable Poster Preview */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl border-2 border-luxury-gold/60 bg-luxury-black p-8 text-center shadow-2xl">
            <div className="rounded-xl border border-luxury-gold/25 p-6 sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-luxury-gold">
                SANDY PHOTO SHARE
              </p>
              <div className="mx-auto my-3 h-px w-20 bg-luxury-gold/60" />
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-luxury-ivory">
                SCAN TO VIEW WEDDING PHOTOS
              </p>

              <h2 className="mt-5 font-serif text-3xl font-semibold text-luxury-ivory">
                {event.bride_name} &amp; {event.groom_name}
              </h2>
              <p className="mt-1 font-serif text-base text-luxury-gold-light">
                {event.title}
              </p>
              <p className="mt-1 text-xs text-stone-400">
                {formatEventDate(event.event_date)}
                {event.venue ? ` • ${event.venue}` : ""}
              </p>

              {/* High-contrast white card with generous quiet zone */}
              <div className="mx-auto my-7 inline-block rounded-xl border border-luxury-gold/40 bg-white p-5 shadow-lg">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/events/${id}/qr?format=png&v=${cacheBust}`}
                  alt={`QR code for ${event.title}`}
                  className="h-56 w-56 object-contain"
                />
              </div>

              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-luxury-ivory">
                YOUR MEMORIES. YOUR MOMENTS.
              </p>
              <p className="mt-1 font-serif text-base italic text-luxury-gold-light">
                CAPTURED WITH LOVE.
              </p>
            </div>
          </div>
        </div>

        {/* Downloads & Token Controls */}
        <div className="space-y-6 lg:col-span-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-luxury-gold" />
                Export QR Assets
              </CardTitle>
              <CardDescription>
                High-contrast QR exports encoded with the live gallery URL.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-luxury-black/60 p-3">
                <code className="flex-1 truncate text-xs text-luxury-gold-light">
                  {galleryUrl}
                </code>
                <Button size="sm" variant="secondary" onClick={copyUrl}>
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Link
                    </>
                  )}
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Button asChild>
                  <a href={`/api/events/${id}/qr?format=png&download=1`}>
                    <Download className="h-4 w-4" />
                    Download PNG (1024px)
                  </a>
                </Button>
                <Button variant="secondary" asChild>
                  <a href={`/api/events/${id}/qr?format=svg&download=1`}>
                    <Download className="h-4 w-4" />
                    Download Vector SVG
                  </a>
                </Button>
              </div>

              <Button variant="outline" className="w-full" asChild>
                <a href={`/api/events/${id}/qr?format=pdf&download=1`}>
                  <FileText className="h-4 w-4" />
                  Download Printable A4 Luxury PDF Poster
                </a>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Link Security &amp; Revocation</CardTitle>
              <CardDescription>
                Token version #{event.token_version}. Regenerating the share token revokes the old QR code immediately.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="destructive"
                onClick={handleRegenerate}
                disabled={regenerating}
              >
                {regenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Regenerating...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4" />
                    Revoke &amp; Regenerate QR Link
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
