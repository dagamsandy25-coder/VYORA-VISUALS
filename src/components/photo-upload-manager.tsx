"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileArchive,
  Loader2,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  Replace,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  detectImageSignature,
  isRawFilename,
  MAX_IMAGE_FILE_BYTES,
} from "@/lib/uploads/file-validation";
import { cn, formatBytes } from "@/lib/utils";
import type { PhotoRecord } from "@/types/database";

type QueueItemState =
  | "queued"
  | "uploading"
  | "uploaded"
  | "processing"
  | "ready"
  | "failed"
  | "cancelled"
  | "paused"
  | "duplicate";

interface UploadQueueItem {
  localId: string;
  file: File;
  sha256?: string;
  width?: number | null;
  height?: number | null;
  photoId?: string;
  progress: number;
  state: QueueItemState;
  attempts: number;
  error?: string;
  replacePhotoId?: string;
}

type ExistingPhoto = PhotoRecord & { thumb_url?: string | null };

const MAX_CONCURRENT_UPLOADS = 3;
const MAX_AUTO_RETRIES = 2;

async function computeFileSha256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function readImageDimensions(
  file: File
): Promise<{ width: number; height: number } | null> {
  if (isRawFilename(file.name)) return null;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function uploadFileViaXhr(
  url: string,
  file: File,
  onProgress: (pct: number) => void,
  registerAbort: (abortFn: () => void) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    registerAbort(() => xhr.abort());

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Storage upload returned HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during storage upload."));
    xhr.onabort = () => reject(new Error("UPLOAD_ABORTED"));

    xhr.open("PUT", url, true);
    xhr.setRequestHeader(
      "Content-Type",
      file.type || "application/octet-stream"
    );
    xhr.send(file);
  });
}

export function PhotoUploadManager({
  eventId,
  eventTitle,
}: {
  eventId: string;
  eventTitle: string;
}) {
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [photos, setPhotos] = useState<ExistingPhoto[]>([]);
  const [totalPhotos, setTotalPhotos] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingPhotos, setLoadingPhotos] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  const activeCountRef = useRef(0);
  const pausedRef = useRef(false);
  const abortMapRef = useRef(new Map<string, () => void>());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  const loadPhotos = useCallback(
    async (cursor?: string | null) => {
      if (!cursor) setLoadingPhotos(true);
      try {
        const url = new URL(
          `/api/events/${eventId}/photos`,
          window.location.origin
        );
        if (cursor) url.searchParams.set("cursor", cursor);
        const res = await fetch(url.toString());
        const data = await res.json();
        if (res.ok) {
          setPhotos((prev) =>
            cursor ? [...prev, ...(data.photos ?? [])] : data.photos ?? []
          );
          setTotalPhotos(data.total ?? 0);
          setNextCursor(data.nextCursor ?? null);
        }
      } finally {
        setLoadingPhotos(false);
      }
    },
    [eventId]
  );

  useEffect(() => {
    void loadPhotos();
  }, [loadPhotos]);

  const updateQueueItem = useCallback(
    (localId: string, patch: Partial<UploadQueueItem>) => {
      setQueue((prev) =>
        prev.map((item) =>
          item.localId === localId ? { ...item, ...patch } : item
        )
      );
    },
    []
  );

  const processSingleItem = useCallback(
    async (item: UploadQueueItem) => {
      try {
        // 1. Validate magic bytes on first 64 bytes before hashing/uploading
        const headerSlice = new Uint8Array(
          await item.file.slice(0, 64).arrayBuffer()
        );
        const sig = detectImageSignature(headerSlice, item.file.name);
        if (!sig.valid) {
          updateQueueItem(item.localId, {
            state: "failed",
            error: sig.reason,
          });
          return;
        }

        if (item.file.size > MAX_IMAGE_FILE_BYTES) {
          updateQueueItem(item.localId, {
            state: "failed",
            error: "File exceeds 100 MB maximum limit.",
          });
          return;
        }

        const sha256 = item.sha256 || (await computeFileSha256(item.file));
        const dims =
          item.width !== undefined
            ? { width: item.width, height: item.height }
            : await readImageDimensions(item.file);

        updateQueueItem(item.localId, {
          sha256,
          width: dims?.width ?? null,
          height: dims?.height ?? null,
          state: "uploading",
          error: undefined,
        });

        // 2. Request signed direct-to-storage upload URL
        const initRes = await fetch(`/api/events/${eventId}/uploads/init`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: item.file.name,
            mime_type:
              sig.kind === "image"
                ? sig.mimeType
                : item.file.type || "application/octet-stream",
            file_size_bytes: item.file.size,
            sha256_hash: sha256,
            width: dims?.width ?? null,
            height: dims?.height ?? null,
            replace_photo_id: item.replacePhotoId ?? null,
          }),
        });

        const initData = await initRes.json();
        if (initRes.status === 409 && initData.duplicate) {
          updateQueueItem(item.localId, {
            state: "duplicate",
            error: initData.error || "Duplicate photograph already exists.",
          });
          return;
        }

        if (!initRes.ok) {
          throw new Error(initData.error || "Failed to initialize upload.");
        }

        const photoId = initData.photoId as string;
        updateQueueItem(item.localId, { photoId });

        await fetch(`/api/events/${eventId}/uploads/${photoId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "uploading" }),
        });

        // 3. Direct-to-Storage XHR PUT upload
        await uploadFileViaXhr(
          initData.signedUploadUrl,
          item.file,
          (pct) => updateQueueItem(item.localId, { progress: pct }),
          (abortFn) => abortMapRef.current.set(item.localId, abortFn)
        );

        abortMapRef.current.delete(item.localId);

        updateQueueItem(item.localId, { state: "uploaded", progress: 100 });
        await fetch(`/api/events/${eventId}/uploads/${photoId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "uploaded" }),
        });

        // 4. Server-side Sharp validation + WebP preview/thumb generation
        updateQueueItem(item.localId, { state: "processing" });
        const procRes = await fetch(
          `/api/events/${eventId}/uploads/${photoId}/process`,
          { method: "POST" }
        );
        const procData = await procRes.json();
        if (!procRes.ok) {
          throw new Error(procData.error || "Server image processing failed.");
        }

        updateQueueItem(item.localId, { state: "ready", progress: 100 });
        if (procData.photo) {
          setPhotos((prev) => {
            const without = prev.filter((p) => p.id !== procData.photo.id);
            return [procData.photo, ...without];
          });
          if (!item.replacePhotoId) {
            setTotalPhotos((c) => c + 1);
          }
        }
      } catch (err) {
        abortMapRef.current.delete(item.localId);
        const message =
          err instanceof Error ? err.message : "Upload interrupted.";

        if (message === "UPLOAD_ABORTED") {
          return;
        }

        // Automatic exponential backoff retry for transient network failures
        const nextAttempts = item.attempts + 1;
        if (nextAttempts <= MAX_AUTO_RETRIES && !pausedRef.current) {
          const delayMs = 1000 * Math.pow(2, nextAttempts);
          updateQueueItem(item.localId, {
            attempts: nextAttempts,
            state: "queued",
            progress: 0,
            error: `Network hiccup — retrying in ${delayMs / 1000}s...`,
          });
          await new Promise((r) => setTimeout(r, delayMs));
          return;
        }

        if (item.photoId) {
          void fetch(`/api/events/${eventId}/uploads/${item.photoId}/status`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "failed", error_message: message }),
          });
        }

        updateQueueItem(item.localId, {
          state: "failed",
          attempts: nextAttempts,
          error: message,
        });
      }
    },
    [eventId, updateQueueItem]
  );

  // Queue scheduler respecting MAX_CONCURRENT_UPLOADS
  useEffect(() => {
    if (isPaused) return;
    const queuedItems = queue.filter((q) => q.state === "queued");
    if (queuedItems.length === 0) return;

    while (
      activeCountRef.current < MAX_CONCURRENT_UPLOADS &&
      queuedItems.length > 0
    ) {
      const next = queuedItems.shift();
      if (!next) break;
      activeCountRef.current += 1;
      void processSingleItem(next).finally(() => {
        activeCountRef.current = Math.max(0, activeCountRef.current - 1);
      });
    }
  }, [queue, isPaused, processSingleItem]);

  // Recover failed uploads automatically when browser comes back online
  useEffect(() => {
    function handleOnline() {
      setQueue((prev) =>
        prev.map((q) =>
          q.state === "failed" && q.error?.toLowerCase().includes("network")
            ? { ...q, state: "queued", error: "Connection restored — retrying" }
            : q
        )
      );
    }
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, []);

  function enqueueFiles(files: FileList | File[], replacePhotoId?: string) {
    const fileArray = Array.from(files);
    const additions: UploadQueueItem[] = fileArray.map((file) => {
      const isSupportedMime = ALLOWED_IMAGE_MIME_TYPES.has(
        file.type.toLowerCase()
      );
      const isSupportedRaw = isRawFilename(file.name);
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      if (!isSupportedMime && !isSupportedRaw && file.type !== "") {
        return {
          localId,
          file,
          progress: 0,
          state: "failed",
          attempts: 0,
          error: "Unsupported file format. Accepted: JPEG, PNG, WebP, or camera RAW.",
        };
      }

      return {
        localId,
        file,
        progress: 0,
        state: "queued",
        attempts: 0,
        replacePhotoId,
      };
    });

    setQueue((prev) => [...additions, ...prev]);
  }

  function handlePauseResume() {
    if (!isPaused) {
      setIsPaused(true);
      abortMapRef.current.forEach((abortFn) => abortFn());
      abortMapRef.current.clear();
      setQueue((prev) =>
        prev.map((q) =>
          q.state === "uploading" ? { ...q, state: "paused", progress: 0 } : q
        )
      );
    } else {
      setIsPaused(false);
      setQueue((prev) =>
        prev.map((q) => (q.state === "paused" ? { ...q, state: "queued" } : q))
      );
    }
  }

  function handleRetryAllFailed() {
    setQueue((prev) =>
      prev.map((q) =>
        q.state === "failed" || q.state === "paused"
          ? { ...q, state: "queued", progress: 0, error: undefined }
          : q
      )
    );
  }

  async function handleCancelItem(item: UploadQueueItem) {
    const abortFn = abortMapRef.current.get(item.localId);
    if (abortFn) abortFn();
    abortMapRef.current.delete(item.localId);
    updateQueueItem(item.localId, { state: "cancelled" });
    if (item.photoId) {
      await fetch(`/api/events/${eventId}/uploads/${item.photoId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
    }
  }

  async function handleRetryServerProcessing(photoId: string) {
    setPhotos((prev) =>
      prev.map((p) => (p.id === photoId ? { ...p, status: "processing" } : p))
    );
    const res = await fetch(
      `/api/events/${eventId}/uploads/${photoId}/process`,
      { method: "POST" }
    );
    const data = await res.json();
    if (res.ok && data.photo) {
      setPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? data.photo : p))
      );
    } else {
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? { ...p, status: "failed", error_message: data.error || "Retry failed" }
            : p
        )
      );
    }
  }

  async function handleDeleteSelected() {
    if (selectedIds.size === 0) return;
    if (
      !window.confirm(
        `Permanently delete ${selectedIds.size} selected photograph(s)?`
      )
    ) {
      return;
    }
    setDeleting(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await fetch(`/api/events/${eventId}/photos`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoIds: ids }),
      });
      if (res.ok) {
        setPhotos((prev) => prev.filter((p) => !selectedIds.has(p.id)));
        setTotalPhotos((c) => Math.max(0, c - ids.length));
        setSelectedIds(new Set());
      }
    } finally {
      setDeleting(false);
    }
  }

  const activeQueue = queue.filter((q) => q.state !== "cancelled");
  const completedCount = activeQueue.filter(
    (q) => q.state === "ready" || q.state === "duplicate"
  ).length;
  const failedCount = activeQueue.filter((q) => q.state === "failed").length;
  const overallPct =
    activeQueue.length > 0
      ? Math.round(
          activeQueue.reduce(
            (acc, q) =>
              acc + (q.state === "ready" || q.state === "duplicate" ? 100 : q.progress),
            0
          ) / activeQueue.length
        )
      : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link href={`/dashboard/events/${eventId}`}>
              <ArrowLeft className="h-4 w-4" />
              Back to Event
            </Link>
          </Button>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-luxury-ivory">
            {eventTitle} — Photo Studio
          </h1>
          <p className="text-sm text-stone-400">
            {totalPhotos} photographs stored in private gallery vault
          </p>
        </div>

        <Button variant="outline" asChild>
          <Link href={`/dashboard/events/${eventId}/qr`}>
            <QrCode className="h-4 w-4" />
            Download QR Poster
          </Link>
        </Button>
      </div>

      {/* Drag & Drop Upload Zone */}
      <Card>
        <CardHeader>
          <CardTitle>Batch Photograph Uploader</CardTitle>
          <CardDescription>
            Direct-to-storage encrypted uploads with SHA-256 duplicate protection and automatic WebP thumbnailing. Supports JPEG, PNG, WebP, and camera RAW archives.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                enqueueFiles(e.dataTransfer.files);
              }
            }}
            className={cn(
              "flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-colors",
              isDragging
                ? "border-luxury-gold bg-luxury-gold/10"
                : "border-luxury-gold/30 bg-luxury-black/40 hover:border-luxury-gold/60"
            )}
          >
            <UploadCloud className="h-10 w-10 text-luxury-gold" />
            <p className="mt-3 font-serif text-xl text-luxury-ivory">
              Drag &amp; drop wedding photographs here
            </p>
            <p className="mt-1 text-xs text-stone-400">
              Upload hundreds of photos in batches up to 100 MB per file
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,.cr2,.cr3,.nef,.arw,.dng,.raf,.orf,.rw2,.pef"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  enqueueFiles(e.target.files);
                  e.target.value = "";
                }
              }}
            />
            <Button
              type="button"
              className="mt-5"
              onClick={() => fileInputRef.current?.click()}
            >
              Select Photographs
            </Button>
          </div>

          {/* Batch Progress & Queue Controls */}
          {activeQueue.length > 0 && (
            <div className="space-y-4 rounded-xl border border-white/10 bg-luxury-black/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-luxury-ivory">
                    Batch Progress: {completedCount}/{activeQueue.length} completed ({overallPct}%)
                  </p>
                  {failedCount > 0 && (
                    <p className="text-xs text-red-300">
                      {failedCount} file(s) need retry
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handlePauseResume}
                  >
                    {isPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        Resume Queue
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        Pause Queue
                      </>
                    )}
                  </Button>
                  {failedCount > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleRetryAllFailed}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry Failed ({failedCount})
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setQueue((prev) =>
                        prev.filter(
                          (q) =>
                            q.state === "uploading" ||
                            q.state === "processing" ||
                            q.state === "queued"
                        )
                      )
                    }
                  >
                    Clear Completed
                  </Button>
                </div>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-luxury-slate">
                <div
                  className="h-full bg-luxury-gold transition-all duration-300"
                  style={{ width: `${overallPct}%` }}
                />
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {activeQueue.map((item) => (
                  <div
                    key={item.localId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/5 bg-luxury-charcoal/80 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-luxury-ivory">
                          {item.file.name}
                        </span>
                        <span className="shrink-0 text-stone-400">
                          {formatBytes(item.file.size)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-luxury-black">
                        <div
                          className={cn(
                            "h-full transition-all",
                            item.state === "failed"
                              ? "bg-red-500"
                              : item.state === "ready"
                              ? "bg-emerald-400"
                              : "bg-luxury-gold"
                          )}
                          style={{
                            width: `${
                              item.state === "ready" ? 100 : item.progress
                            }%`,
                          }}
                        />
                      </div>
                      {item.error && (
                        <p className="mt-1 text-[11px] text-red-300">
                          {item.error}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Badge
                        variant={
                          item.state === "ready"
                            ? "success"
                            : item.state === "failed"
                            ? "danger"
                            : item.state === "duplicate"
                            ? "neutral"
                            : "gold"
                        }
                      >
                        {item.state}
                      </Badge>

                      {item.state === "failed" && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQueueItem(item.localId, {
                              state: "queued",
                              progress: 0,
                              error: undefined,
                            })
                          }
                          className="rounded p-1 text-luxury-gold hover:bg-white/5"
                          title="Retry upload"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {(item.state === "queued" ||
                        item.state === "uploading" ||
                        item.state === "paused") && (
                        <button
                          type="button"
                          onClick={() => handleCancelItem(item)}
                          className="rounded p-1 text-stone-400 hover:bg-white/5 hover:text-red-300"
                          title="Cancel upload"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Hidden input for replacing a single photo */}
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const targetId = replaceTargetId;
          if (e.target.files?.length && targetId) {
            enqueueFiles([e.target.files[0]!], targetId);
            setReplaceTargetId(null);
            e.target.value = "";
          }
        }}
      />

      {/* Uploaded Gallery Photos Manager */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Event Photographs ({totalPhotos})</CardTitle>
            <CardDescription>
              Select photographs to delete or replace an image without changing your QR code.
            </CardDescription>
          </div>
          {selectedIds.size > 0 && (
            <Button
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={handleDeleteSelected}
            >
              <Trash2 className="h-4 w-4" />
              Delete Selected ({selectedIds.size})
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {loadingPhotos ? (
            <div className="flex items-center justify-center py-12 text-stone-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-luxury-gold" />
              Loading event photographs...
            </div>
          ) : photos.length === 0 ? (
            <div className="rounded-xl border border-dashed border-luxury-gold/20 p-10 text-center text-sm text-stone-400">
              No photographs uploaded yet. Drag and drop images above to begin.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {photos.map((photo) => {
                  const selected = selectedIds.has(photo.id);
                  return (
                    <div
                      key={photo.id}
                      className={cn(
                        "group relative overflow-hidden rounded-lg border bg-luxury-black",
                        selected
                          ? "border-luxury-gold ring-2 ring-luxury-gold"
                          : "border-white/10"
                      )}
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden bg-luxury-charcoal">
                        {photo.is_raw_archive ? (
                          <div className="flex h-full flex-col items-center justify-center p-2 text-center">
                            <FileArchive className="h-7 w-7 text-luxury-gold" />
                            <span className="mt-1 text-[11px] font-medium text-stone-300">
                              RAW Archive
                            </span>
                          </div>
                        ) : photo.thumb_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photo.thumb_url}
                            alt={photo.original_filename}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-stone-500">
                            {photo.status === "failed" ? (
                              <AlertTriangle className="h-5 w-5 text-red-400" />
                            ) : (
                              <Loader2 className="h-5 w-5 animate-spin text-luxury-gold" />
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1 p-2 text-[11px]">
                        <span className="truncate text-stone-300">
                          {photo.original_filename}
                        </span>
                        {photo.status === "ready" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : photo.status === "failed" ? (
                          <button
                            type="button"
                            onClick={() => handleRetryServerProcessing(photo.id)}
                            className="shrink-0 text-red-300 hover:underline"
                          >
                            Retry
                          </button>
                        ) : (
                          <span className="shrink-0 text-luxury-gold">
                            {photo.status}
                          </span>
                        )}
                      </div>

                      {/* Selection checkbox + Replace action */}
                      <div className="absolute left-2 top-2 flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(photo.id)) next.delete(photo.id);
                              else next.add(photo.id);
                              return next;
                            })
                          }
                          aria-label={`Select ${photo.original_filename}`}
                          className={cn(
                            "flex h-6 w-6 items-center justify-center rounded border text-xs font-bold shadow",
                            selected
                              ? "border-luxury-gold bg-luxury-gold text-luxury-black"
                              : "border-white/50 bg-black/60 text-white"
                          )}
                        >
                          {selected ? "✓" : ""}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setReplaceTargetId(photo.id);
                          replaceInputRef.current?.click();
                        }}
                        title="Replace photograph"
                        className="absolute right-2 top-2 rounded bg-black/70 p-1.5 text-stone-200 opacity-0 transition-opacity hover:text-luxury-gold group-hover:opacity-100"
                      >
                        <Replace className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {nextCursor && (
                <div className="mt-6 text-center">
                  <Button
                    variant="outline"
                    onClick={() => loadPhotos(nextCursor)}
                  >
                    Load More Photographs
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
