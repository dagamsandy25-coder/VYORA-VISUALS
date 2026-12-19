"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Archive,
  CalendarHeart,
  Loader2,
  Lock,
  PlusCircle,
  QrCode,
  RotateCcw,
  Search,
  Settings2,
  UploadCloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatEventDate } from "@/lib/utils";
import type { EventRecord, EventStatus } from "@/types/database";

type EventWithCount = Omit<EventRecord, "pin_hash"> & { photo_count?: number };

export default function EventsDirectoryPage() {
  const [events, setEvents] = useState<EventWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | EventStatus>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadEvents() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/events");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load events.");
      setEvents(data.events ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load events.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEvents();
  }, []);

  async function toggleArchive(event: EventWithCount) {
    setBusyId(event.id);
    const nextStatus: EventStatus =
      event.status === "archived" ? "active" : "archived";
    try {
      const res = await fetch(`/api/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setEvents((prev) =>
          prev.map((item) =>
            item.id === event.id ? { ...item, status: nextStatus } : item
          )
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  const filtered = events.filter((e) => {
    if (statusFilter !== "all" && e.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.bride_name.toLowerCase().includes(q) ||
      e.groom_name.toLowerCase().includes(q) ||
      (e.venue || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-luxury-gold">
            Event Management
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-luxury-ivory">
            Wedding &amp; Event Galleries
          </h1>
        </div>
        <Button asChild>
          <Link href="/dashboard/events/new">
            <PlusCircle className="h-4 w-4" />
            New Event
          </Link>
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["all", "active", "draft", "archived"] as const).map((tab) => (
            <Button
              key={tab}
              size="sm"
              variant={statusFilter === tab ? "default" : "secondary"}
              onClick={() => setStatusFilter(tab)}
              className="capitalize"
            >
              {tab}
            </Button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <Input
            placeholder="Search couple, title, venue..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-stone-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-luxury-gold" />
          Loading your event galleries...
        </div>
      ) : error ? (
        <Card>
          <CardContent className="p-8 text-center text-red-300">
            <p>{error}</p>
            <Button className="mt-4" variant="outline" onClick={loadEvents}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <CalendarHeart className="mx-auto h-10 w-10 text-luxury-gold/70" />
            <h2 className="mt-3 font-serif text-2xl text-luxury-ivory">
              No matching events
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Create a new wedding or event gallery to upload photographs and generate a QR poster.
            </p>
            <Button className="mt-5" asChild>
              <Link href="/dashboard/events/new">Create Your First Event</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((event) => (
            <Card key={event.id} className="overflow-hidden">
              <CardContent className="space-y-4 p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/dashboard/events/${event.id}`}
                        className="font-serif text-2xl font-semibold text-luxury-ivory hover:text-luxury-gold-light"
                      >
                        {event.title}
                      </Link>
                      <Badge
                        variant={
                          event.status === "active"
                            ? "success"
                            : event.status === "archived"
                            ? "neutral"
                            : "gold"
                        }
                      >
                        {event.status}
                      </Badge>
                      {event.is_pin_enabled && (
                        <Badge variant="gold">
                          <Lock className="h-3 w-3" />
                          PIN
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-luxury-gold-light">
                      {event.bride_name} &amp; {event.groom_name}
                    </p>
                    <p className="mt-1 text-xs text-stone-400">
                      {formatEventDate(event.event_date)}
                      {event.venue ? ` • ${event.venue}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-serif text-xl font-semibold text-luxury-ivory">
                      {event.photo_count ?? 0}
                    </p>
                    <p className="text-[11px] uppercase tracking-wider text-stone-400">
                      Photos
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
                  <Button size="sm" asChild>
                    <Link href={`/dashboard/events/${event.id}/photos`}>
                      <UploadCloud className="h-3.5 w-3.5" />
                      Upload &amp; Photos
                    </Link>
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/dashboard/events/${event.id}/qr`}>
                      <QrCode className="h-3.5 w-3.5" />
                      QR Poster
                    </Link>
                  </Button>
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={`/dashboard/events/${event.id}`}>
                      <Settings2 className="h-3.5 w-3.5" />
                      Manage
                    </Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyId === event.id}
                    onClick={() => toggleArchive(event)}
                  >
                    {event.status === "archived" ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
