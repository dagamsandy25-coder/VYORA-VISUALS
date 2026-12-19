import Link from "next/link";
import {
  Activity,
  CalendarHeart,
  HardDrive,
  Image as ImageIcon,
  PlusCircle,
  QrCode,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { requirePageUser } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatBytes, formatEventDate } from "@/lib/utils";
import type { AuditLog, EventRecord } from "@/types/database";

export default async function DashboardOverviewPage() {
  const { user, profile } = await requirePageUser();
  const admin = createSupabaseAdminClient();

  const { data: memberRows } = await admin
    .from("event_members")
    .select("event_id")
    .eq("user_id", user.id);

  const memberIds = (memberRows ?? []).map((m) => m.event_id as string);
  let eventsQuery = admin
    .from("events")
    .select("*")
    .order("created_at", { ascending: false });

  if (memberIds.length > 0) {
    eventsQuery = eventsQuery.or(
      `photographer_id.eq.${user.id},id.in.(${memberIds.join(",")})`
    );
  } else {
    eventsQuery = eventsQuery.eq("photographer_id", user.id);
  }

  const { data: eventsData } = await eventsQuery;
  const events = (eventsData ?? []) as EventRecord[];
  const eventIds = events.map((e) => e.id);

  let totalPhotos = 0;
  let storageBytes = 0;
  let recentUploads: Array<{
    id: string;
    original_filename: string;
    status: string;
    file_size_bytes: number;
    created_at: string;
    event_id: string;
  }> = [];
  let recentActivity: AuditLog[] = [];

  if (eventIds.length > 0) {
    const [{ data: photosStats }, { data: recentPhotoRows }, { data: activityRows }] =
      await Promise.all([
        admin
          .from("photos")
          .select("file_size_bytes, status")
          .in("event_id", eventIds)
          .neq("status", "cancelled"),
        admin
          .from("photos")
          .select("id, original_filename, status, file_size_bytes, created_at, event_id")
          .in("event_id", eventIds)
          .neq("status", "cancelled")
          .order("created_at", { ascending: false })
          .limit(6),
        admin
          .from("audit_logs")
          .select("*")
          .in("event_id", eventIds)
          .order("created_at", { ascending: false })
          .limit(8),
      ]);

    totalPhotos = photosStats?.length ?? 0;
    storageBytes = (photosStats ?? []).reduce(
      (sum, row) => sum + ((row.file_size_bytes as number) || 0),
      0
    );
    recentUploads = (recentPhotoRows ?? []) as typeof recentUploads;
    recentActivity = (activityRows ?? []) as AuditLog[];
  }

  const activeGalleries = events.filter(
    (e) =>
      e.status === "active" &&
      e.guest_access_enabled &&
      (!e.expires_at || new Date(e.expires_at).getTime() > Date.now())
  );

  const eventTitleMap = new Map(events.map((e) => [e.id, e.title]));

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-luxury-gold">
            {profile?.studio_name || "Photographer Dashboard"}
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-luxury-ivory sm:text-4xl">
            Studio Overview
          </h1>
        </div>
        <Button asChild>
          <Link href="/dashboard/events/new">
            <PlusCircle className="h-4 w-4" />
            Create Wedding Event
          </Link>
        </Button>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Total Events</CardDescription>
            <CalendarHeart className="h-4 w-4 text-luxury-gold" />
          </CardHeader>
          <CardContent>
            <p className="font-serif text-3xl font-semibold">{events.length}</p>
            <p className="mt-1 text-xs text-stone-400">
              {activeGalleries.length} active guest galleries
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Total Photographs</CardDescription>
            <ImageIcon className="h-4 w-4 text-luxury-gold" />
          </CardHeader>
          <CardContent>
            <p className="font-serif text-3xl font-semibold">{totalPhotos}</p>
            <p className="mt-1 text-xs text-stone-400">
              Originals &amp; optimized WebP previews
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Storage Usage</CardDescription>
            <HardDrive className="h-4 w-4 text-luxury-gold" />
          </CardHeader>
          <CardContent>
            <p className="font-serif text-3xl font-semibold">
              {formatBytes(storageBytes)}
            </p>
            <p className="mt-1 text-xs text-stone-400">
              Private encrypted storage buckets
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Active Galleries</CardDescription>
            <Sparkles className="h-4 w-4 text-luxury-gold" />
          </CardHeader>
          <CardContent>
            <p className="font-serif text-3xl font-semibold">
              {activeGalleries.length}
            </p>
            <p className="mt-1 text-xs text-stone-400">
              Live QR links accepting guests
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Active Galleries + Recent Uploads + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Active Galleries</CardTitle>
              <CardDescription>
                Quickly upload photos or export your event QR posters.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard/events">View All</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {activeGalleries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-luxury-gold/25 p-8 text-center">
                <p className="font-serif text-lg text-luxury-ivory">
                  No active galleries yet
                </p>
                <p className="mt-1 text-sm text-stone-400">
                  Create your first wedding or event gallery to generate a permanent QR code.
                </p>
                <Button className="mt-4" size="sm" asChild>
                  <Link href="/dashboard/events/new">Create Event</Link>
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {activeGalleries.slice(0, 5).map((event) => (
                  <div
                    key={event.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-white/10 bg-luxury-black/50 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/dashboard/events/${event.id}`}
                          className="font-serif text-lg font-semibold text-luxury-ivory hover:text-luxury-gold-light"
                        >
                          {event.title}
                        </Link>
                        {event.is_pin_enabled && <Badge>PIN Protected</Badge>}
                      </div>
                      <p className="text-xs text-stone-400">
                        {event.bride_name} &amp; {event.groom_name} •{" "}
                        {formatEventDate(event.event_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="sm" asChild>
                        <Link href={`/dashboard/events/${event.id}/photos`}>
                          <UploadCloud className="h-3.5 w-3.5" />
                          Photos
                        </Link>
                      </Button>
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/dashboard/events/${event.id}/qr`}>
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UploadCloud className="h-5 w-5 text-luxury-gold" />
                Recent Uploads
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentUploads.length === 0 ? (
                <p className="text-sm text-stone-400">
                  No photographs uploaded yet.
                </p>
              ) : (
                <ul className="space-y-2.5 text-sm">
                  {recentUploads.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 border-b border-white/5 pb-2 last:border-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-luxury-ivory">
                          {item.original_filename}
                        </p>
                        <p className="truncate text-xs text-stone-400">
                          {eventTitleMap.get(item.event_id) || "Event"} •{" "}
                          {formatBytes(item.file_size_bytes)}
                        </p>
                      </div>
                      <Badge
                        variant={
                          item.status === "ready"
                            ? "success"
                            : item.status === "failed"
                            ? "danger"
                            : "neutral"
                        }
                      >
                        {item.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-luxury-gold" />
                Recent Activity
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentActivity.length === 0 ? (
                <p className="text-sm text-stone-400">
                  Activity logs appear here as you manage events and photos.
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {recentActivity.map((log) => (
                    <li
                      key={log.id}
                      className="flex items-center justify-between gap-2 border-b border-white/5 pb-2 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-luxury-ivory">
                          {log.action}
                        </p>
                        <p className="text-stone-400">
                          {log.event_id
                            ? eventTitleMap.get(log.event_id) || "Event"
                            : "Studio"}
                        </p>
                      </div>
                      <span className="shrink-0 text-stone-500">
                        {new Date(log.created_at).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
