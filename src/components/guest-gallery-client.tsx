"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Calendar,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  Loader2,
  MapPin,
  MessageCircle,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn, formatBytes, formatEventDate } from "@/lib/utils";
import type { GallerySettings, GuestPhotoDTO, ZipJob } from "@/types/database";

interface GuestGalleryEventInfo {
  id: string;
  title: string;
  bride_name: string;
  groom_name: string;
  event_date: string | null;
  venue: string | null;
  description: string | null;
}

export function GuestGalleryClient({
  token,
  event,
  settings,
  coverUrl,
  initialPhotos,
  initialNextCursor,
  totalReady,
}: {
  token: string;
  event: GuestGalleryEventInfo;
  settings: GallerySettings;
  coverUrl: string | null;
  initialPhotos: GuestPhotoDTO[];
  initialNextCursor: string | null;
  totalReady: number;
}) {
  const [photos, setPhotos] = useState<GuestPhotoDTO[]>(initialPhotos);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [loadingMore, setLoadingMore] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Batch ZIP job state
  const [zipJob, setZipJob] = useState<ZipJob | null>(null);
  const [zipDownloadUrl, setZipDownloadUrl] = useState<string | null>(null);
  const [zipVariant, setZipVariant] = useState<"original" | "preview">("original");
  const [zipBusy, setZipBusy] = useState(false);

  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const url = new URL(
        `/api/gallery/${token}/photos`,
        window.location.origin
      );
      url.searchParams.set("cursor", nextCursor);
      const res = await fetch(url.toString());
      const data = await res.json();
      if (res.ok && data.photos) {
        setPhotos((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const uniqueNew = (data.photos as GuestPhotoDTO[]).filter(
            (p) => !seen.has(p.id)
          );
          return [...prev, ...uniqueNew];
        });
        setNextCursor(data.nextCursor ?? null);
      }
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, token]);

  // Infinite scroll prefetching on mobile & desktop
  useEffect(() => {
    const el = loadMoreTriggerRef.current;
    if (!el || !nextCursor) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMore();
        }
      },
      { rootMargin: "400px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [nextCursor, loadMore]);

  // Lightbox keyboard navigation
  useEffect(() => {
    if (lightboxIndex === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setLightboxIndex(null);
      if (e.key === "ArrowRight") {
        setLightboxIndex((idx) =>
          idx === null ? null : Math.min(photos.length - 1, idx + 1)
        );
      }
      if (e.key === "ArrowLeft") {
        setLightboxIndex((idx) => (idx === null ? null : Math.max(0, idx - 1)));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, photos.length]);

  async function downloadSingle(
    photo: GuestPhotoDTO,
    variant: "original" | "preview"
  ) {
    setDownloadingId(photo.id);
    try {
      const res = await fetch(
        `/api/gallery/${token}/download/${photo.id}?variant=${variant}`
      );
      const data = await res.json();
      if (!res.ok || !data.downloadUrl) {
        throw new Error(data.error || "Download failed.");
      }

      const anchor = document.createElement("a");
      anchor.href = data.downloadUrl;
      anchor.download = data.filename || photo.original_filename;
      anchor.rel = "noopener noreferrer";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      showToast(`Downloading ${data.filename || photo.original_filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloadingId(null);
    }
  }

  async function shareViaNative(photo?: GuestPhotoDTO) {
    const galleryUrl = window.location.href;
    const shareTitle = `${event.bride_name} & ${event.groom_name} — ${event.title}`;
    const shareText = `View wedding memories from ${event.bride_name} & ${event.groom_name} on SANDY PHOTO SHARE`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        if (photo?.preview_url && navigator.canShare) {
          const imgRes = await fetch(photo.preview_url);
          const blob = await imgRes.blob();
          const file = new File(
            [blob],
            `${photo.original_filename.replace(/\.[^.]+$/, "")}.webp`,
            { type: blob.type || "image/webp" }
          );
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: shareTitle,
              text: shareText,
              files: [file],
            });
            return;
          }
        }
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: galleryUrl,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }

    await navigator.clipboard.writeText(galleryUrl);
    showToast("Gallery link copied to clipboard.");
  }

  function shareViaWhatsApp(photo?: GuestPhotoDTO) {
    const galleryUrl = window.location.href;
    const text = photo
      ? `Check out this wedding photo from ${event.bride_name} & ${event.groom_name} (${event.title}): ${galleryUrl}`
      : `View wedding photos from ${event.bride_name} & ${event.groom_name} (${event.title}): ${galleryUrl}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  async function startBatchZip(variant: "original" | "preview") {
    if (selectedIds.size === 0) return;
    setZipBusy(true);
    setZipDownloadUrl(null);
    setZipVariant(variant);

    try {
      const res = await fetch(`/api/gallery/${token}/zip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          photo_ids: Array.from(selectedIds),
          variant,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.job) {
        throw new Error(data.error || "Unable to prepare ZIP archive.");
      }
      setZipJob(data.job);
    } catch (err) {
      setZipBusy(false);
      showToast(err instanceof Error ? err.message : "ZIP creation failed.");
    }
  }

  // Poll active ZIP job until ready or failed
  useEffect(() => {
    if (!zipJob || zipJob.status === "ready" || zipJob.status === "failed" || zipJob.status === "expired") {
      return;
    }

    const timer = setInterval(async () => {
      const res = await fetch(`/api/gallery/${token}/zip/${zipJob.id}`);
      const data = await res.json();
      if (res.ok && data.job) {
        setZipJob(data.job);
        if (data.job.status === "ready" && data.downloadUrl) {
          setZipDownloadUrl(data.downloadUrl);
          setZipBusy(false);
          const a = document.createElement("a");
          a.href = data.downloadUrl;
          a.rel = "noopener noreferrer";
          document.body.appendChild(a);
          a.click();
          a.remove();
        } else if (data.job.status === "failed") {
          setZipBusy(false);
          showToast(data.job.error_message || "ZIP archive failed.");
        }
      }
    }, 1500);

    return () => clearInterval(timer);
  }, [zipJob, token, showToast]);

  const activePhoto =
    lightboxIndex !== null ? photos[lightboxIndex] ?? null : null;

  return (
    <div className="min-h-screen bg-luxury-black pb-28 text-luxury-ivory">
      {/* Top Minimal Brand Bar */}
      <header className="sticky top-0 z-30 border-b border-luxury-gold/15 bg-luxury-black/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <BrandLogo href={`/g/${token}`} compact />

          <div className="flex items-center gap-2">
            {settings.allow_whatsapp_share && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => shareViaWhatsApp()}
                title="Share gallery on WhatsApp"
              >
                <MessageCircle className="h-4 w-4 text-emerald-400" />
                <span className="hidden sm:inline">WhatsApp</span>
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => shareViaNative()}
              title="Share gallery"
            >
              <Share2 className="h-4 w-4 text-luxury-gold" />
              <span className="hidden sm:inline">Share</span>
            </Button>
            {settings.allow_batch_download && photos.length > 0 && (
              <Button
                size="sm"
                variant={selectMode ? "default" : "outline"}
                onClick={() => {
                  setSelectMode((s) => !s);
                  if (selectMode) setSelectedIds(new Set());
                }}
              >
                <CheckSquare className="h-4 w-4" />
                {selectMode ? "Done" : "Select"}
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Luxury Wedding Cover Banner */}
      {settings.show_cover_banner && (
        <section className="relative overflow-hidden border-b border-luxury-gold/20">
          {coverUrl ? (
            <div className="relative h-64 w-full sm:h-80 lg:h-96">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={coverUrl}
                alt={event.title}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-luxury-black via-luxury-black/55 to-luxury-black/25" />
            </div>
          ) : (
            <div className="h-44 bg-[radial-gradient(ellipse_at_top,_rgba(201,162,77,0.22),_transparent_70%)] sm:h-52" />
          )}

          <div className="mx-auto max-w-5xl px-4 pb-10 pt-6 text-center sm:px-6 -mt-20 relative z-10">
            <Badge className="mb-3">
              <Sparkles className="h-3 w-3" />
              {totalReady} Photographs
            </Badge>
            <h1 className="font-serif text-4xl font-semibold tracking-wide text-luxury-ivory sm:text-5xl">
              {event.bride_name} &amp; {event.groom_name}
            </h1>
            <p className="mt-2 font-serif text-xl text-luxury-gold-light">
              {event.title}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-stone-300">
              {event.event_date && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-luxury-gold" />
                  {formatEventDate(event.event_date)}
                </span>
              )}
              {event.venue && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-luxury-gold" />
                  {event.venue}
                </span>
              )}
            </div>
            {event.description && (
              <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-stone-300">
                {event.description}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Multi-Select Toolbar */}
      {selectMode && (
        <div className="border-b border-luxury-gold/20 bg-luxury-charcoal/90 px-4 py-3">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-luxury-ivory">
              {selectedIds.size} of {photos.length} loaded selected
            </span>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setSelectedIds(new Set(photos.map((p) => p.id)))}
              >
                Select All Loaded
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Responsive Mobile-First Photo Grid */}
      <main className="mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
        {photos.length === 0 ? (
          <div className="luxury-card mx-auto max-w-lg rounded-2xl p-10 text-center">
            <p className="font-serif text-2xl text-luxury-ivory">
              Gallery Is Being Curated
            </p>
            <p className="mt-2 text-sm text-stone-400">
              The photographer has not published photographs to this gallery yet. Please check back shortly!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4">
            {photos.map((photo, index) => {
              const selected = selectedIds.has(photo.id);
              return (
                <div
                  key={photo.id}
                  onClick={() => {
                    if (selectMode) {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(photo.id)) next.delete(photo.id);
                        else next.add(photo.id);
                        return next;
                      });
                    } else {
                      setLightboxIndex(index);
                    }
                  }}
                  className={cn(
                    "group relative aspect-[4/5] cursor-pointer overflow-hidden rounded-lg border bg-luxury-charcoal transition-transform duration-200 active:scale-[0.98]",
                    selected
                      ? "border-luxury-gold ring-2 ring-luxury-gold"
                      : "border-white/10 hover:border-luxury-gold/40"
                  )}
                >
                  {photo.is_raw_archive ? (
                    <div className="flex h-full flex-col items-center justify-center p-4 text-center">
                      <FileArchive className="h-9 w-9 text-luxury-gold" />
                      <p className="mt-2 truncate w-full text-xs text-stone-300">
                        {photo.original_filename}
                      </p>
                      <span className="mt-1 text-[10px] uppercase tracking-wider text-luxury-gold">
                        RAW Original
                      </span>
                    </div>
                  ) : photo.thumb_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo.thumb_url}
                      alt={photo.original_filename}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : null}

                  {selectMode && (
                    <div
                      className={cn(
                        "absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border shadow-md",
                        selected
                          ? "border-luxury-gold bg-luxury-gold text-luxury-black"
                          : "border-white/70 bg-black/55 text-white"
                      )}
                    >
                      {selected && <Check className="h-4 w-4 stroke-[3]" />}
                    </div>
                  )}

                  {!selectMode && settings.allow_original_download && (
                    <button
                      type="button"
                      aria-label={`Download ${photo.original_filename}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void downloadSingle(photo, "original");
                      }}
                      className="absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-luxury-gold hover:text-luxury-black sm:opacity-0 sm:group-hover:opacity-100"
                    >
                      {downloadingId === photo.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Cursor Pagination Trigger */}
        {nextCursor && (
          <div ref={loadMoreTriggerRef} className="mt-8 text-center">
            <Button
              variant="outline"
              size="lg"
              onClick={loadMore}
              disabled={loadingMore}
            >
              {loadingMore ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading More Memories...
                </>
              ) : (
                "Load More Photos"
              )}
            </Button>
          </div>
        )}
      </main>

      {/* Sticky Multi-Select Download Dock */}
      {(selectMode && selectedIds.size > 0) || zipJob ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-luxury-gold/30 bg-luxury-charcoal/95 p-3 backdrop-blur-lg">
          <div className="mx-auto flex max-w-4xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {zipJob && zipJob.status !== "ready" && zipJob.status !== "failed" ? (
              <div className="flex items-center gap-3 text-sm">
                <Loader2 className="h-4 w-4 animate-spin text-luxury-gold" />
                <span>
                  Preparing {zipVariant} ZIP: {zipJob.processed_files} /{" "}
                  {zipJob.total_files} photos...
                </span>
              </div>
            ) : zipJob?.status === "ready" && zipDownloadUrl ? (
              <div className="flex flex-1 items-center justify-between gap-3">
                <span className="text-sm text-emerald-300">
                  Archive ready ({formatBytes(zipJob.file_size_bytes || 0)})
                </span>
                <div className="flex gap-2">
                  <Button size="sm" asChild>
                    <a href={zipDownloadUrl} rel="noopener noreferrer">
                      <Download className="h-4 w-4" />
                      Download ZIP
                    </a>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setZipJob(null);
                      setZipDownloadUrl(null);
                    }}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium text-luxury-ivory">
                  {selectedIds.size} photograph(s) selected
                </p>
                <div className="flex flex-wrap gap-2">
                  {settings.allow_original_download && (
                    <Button
                      size="sm"
                      disabled={zipBusy}
                      onClick={() => startBatchZip("original")}
                    >
                      <Download className="h-4 w-4" />
                      Download Originals ZIP
                    </Button>
                  )}
                  {settings.allow_preview_download && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={zipBusy}
                      onClick={() => startBatchZip("preview")}
                    >
                      <Download className="h-4 w-4" />
                      WebP ZIP
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* Full-Screen Lightbox Viewer with Swipe & Keyboard Navigation */}
      {activePhoto && lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-md"
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const startX = touchStartXRef.current;
            const endX = e.changedTouches[0]?.clientX;
            if (startX === null || endX === undefined) return;
            const delta = endX - startX;
            if (delta < -50 && lightboxIndex < photos.length - 1) {
              setLightboxIndex(lightboxIndex + 1);
            } else if (delta > 50 && lightboxIndex > 0) {
              setLightboxIndex(lightboxIndex - 1);
            }
            touchStartXRef.current = null;
          }}
        >
          {/* Lightbox Header */}
          <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-luxury-ivory">
                {activePhoto.original_filename}
              </p>
              <p className="text-xs text-stone-400">
                {lightboxIndex + 1} of {photos.length} •{" "}
                {formatBytes(activePhoto.file_size_bytes)}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close viewer"
              onClick={() => setLightboxIndex(null)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Image Stage */}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden p-3 sm:p-6">
            {lightboxIndex > 0 && (
              <button
                type="button"
                aria-label="Previous photo"
                onClick={() => setLightboxIndex(lightboxIndex - 1)}
                className="absolute left-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white hover:bg-luxury-gold hover:text-luxury-black"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            {activePhoto.is_raw_archive ? (
              <div className="text-center">
                <FileArchive className="mx-auto h-16 w-16 text-luxury-gold" />
                <p className="mt-3 font-serif text-2xl">
                  Camera RAW Original Archive
                </p>
                <p className="mt-1 text-sm text-stone-400">
                  Download this file to edit in Lightroom or Capture One.
                </p>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={activePhoto.preview_url || activePhoto.thumb_url || ""}
                alt={activePhoto.original_filename}
                className="max-h-full max-w-full rounded-md object-contain shadow-2xl"
              />
            )}

            {lightboxIndex < photos.length - 1 && (
              <button
                type="button"
                aria-label="Next photo"
                onClick={() => setLightboxIndex(lightboxIndex + 1)}
                className="absolute right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white hover:bg-luxury-gold hover:text-luxury-black"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>

          {/* Lightbox Action Dock */}
          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-luxury-black/90 px-4 py-3">
            {settings.allow_original_download && (
              <Button
                size="sm"
                disabled={downloadingId === activePhoto.id}
                onClick={() => downloadSingle(activePhoto, "original")}
              >
                <Download className="h-4 w-4" />
                Download Original
              </Button>
            )}
            {settings.allow_preview_download && !activePhoto.is_raw_archive && (
              <Button
                size="sm"
                variant="secondary"
                disabled={downloadingId === activePhoto.id}
                onClick={() => downloadSingle(activePhoto, "preview")}
              >
                <Download className="h-4 w-4" />
                Optimized WebP
              </Button>
            )}
            {settings.allow_whatsapp_share && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => shareViaWhatsApp(activePhoto)}
              >
                <MessageCircle className="h-4 w-4 text-emerald-400" />
                WhatsApp
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => shareViaNative(activePhoto)}
            >
              <Share2 className="h-4 w-4" />
              Share
            </Button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full border border-luxury-gold/40 bg-luxury-charcoal px-4 py-2 text-xs font-medium text-luxury-ivory shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
