import Link from "next/link";
import { AlertCircle, Clock, LockKeyhole } from "lucide-react";
import {
  fetchGuestPhotosPage,
  resolveGuestGallery,
} from "@/lib/gallery/guest-service";
import { BrandLogo } from "@/components/brand-logo";
import { GuestPinGate } from "@/components/guest-pin-gate";
import { GuestGalleryClient } from "@/components/guest-gallery-client";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

function GalleryStatusScreen({
  icon: Icon,
  title,
  subtitle,
  description,
}: {
  icon: typeof AlertCircle;
  title: string;
  subtitle: string;
  description: string;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-luxury-black px-4 py-12 text-center text-luxury-ivory">
      <div className="mb-8">
        <BrandLogo compact />
      </div>
      <Card className="w-full max-w-md">
        <CardContent className="space-y-4 p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-luxury-gold/40 bg-luxury-gold/10 text-luxury-gold">
            <Icon className="h-6 w-6" />
          </div>
          <p className="text-xs uppercase tracking-[0.22em] text-luxury-gold">
            {subtitle}
          </p>
          <h1 className="font-serif text-3xl font-semibold text-luxury-ivory">
            {title}
          </h1>
          <p className="text-sm leading-relaxed text-stone-400">{description}</p>
          <Link
            href="/"
            className="inline-block pt-2 text-xs font-medium text-luxury-gold-light hover:underline"
          >
            SANDY PHOTO SHARE
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

export default async function GuestGalleryPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const resolved = await resolveGuestGallery(token);

  if (resolved.status === "not_configured") {
    return (
      <GalleryStatusScreen
        icon={AlertCircle}
        subtitle="Setup Required"
        title="Gallery Backend Not Configured"
        description="Supabase environment credentials have not been configured on this deployment yet. Please configure .env.local or Vercel environment variables."
      />
    );
  }

  if (resolved.status === "not_found") {
    return (
      <GalleryStatusScreen
        icon={AlertCircle}
        subtitle="Access Unavailable"
        title="Gallery Link Not Found"
        description="This QR code or gallery link is invalid or has been revoked by the photographer. Please ask the event host for the updated QR code."
      />
    );
  }

  if (resolved.status === "disabled") {
    return (
      <GalleryStatusScreen
        icon={LockKeyhole}
        subtitle="Gallery Paused"
        title={resolved.eventTitle}
        description="Guest access to this wedding gallery is currently disabled by the photographer."
      />
    );
  }

  if (resolved.status === "expired") {
    return (
      <GalleryStatusScreen
        icon={Clock}
        subtitle="Gallery Expired"
        title={resolved.coupleNames}
        description={`The online viewing window for "${resolved.eventTitle}" has ended. Please contact the studio or couple to request an archive link.`}
      />
    );
  }

  if (resolved.status === "pin_required") {
    return (
      <GuestPinGate
        token={token}
        eventTitle={resolved.event.title}
        brideName={resolved.event.bride_name}
        groomName={resolved.event.groom_name}
        eventDate={resolved.event.event_date}
        venue={resolved.event.venue}
        coverUrl={resolved.coverUrl}
      />
    );
  }

  const page = await fetchGuestPhotosPage({
    eventId: resolved.event.id,
    sortOrder: resolved.settings.sort_order,
    limit: 24,
  });

  return (
    <GuestGalleryClient
      token={token}
      event={{
        id: resolved.event.id,
        title: resolved.event.title,
        bride_name: resolved.event.bride_name,
        groom_name: resolved.event.groom_name,
        event_date: resolved.event.event_date,
        venue: resolved.event.venue,
        description: resolved.event.description,
      }}
      settings={resolved.settings}
      coverUrl={resolved.coverUrl}
      initialPhotos={page.photos}
      initialNextCursor={page.nextCursor}
      totalReady={page.totalReady}
    />
  );
}
