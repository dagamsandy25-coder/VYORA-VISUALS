import "server-only";
import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logWarn } from "@/lib/security/logger";
import {
  getGuestCookieName,
  verifyGuestSession,
} from "@/lib/security/tokens";
import type {
  EventRecord,
  GallerySettings,
  GuestPhotoDTO,
  PhotoRecord,
} from "@/types/database";

export type GuestGalleryResolution =
  | { status: "not_configured" }
  | { status: "not_found" }
  | { status: "disabled"; eventTitle: string }
  | { status: "expired"; eventTitle: string; coupleNames: string }
  | {
      status: "pin_required";
      event: Pick<
        EventRecord,
        "id" | "title" | "bride_name" | "groom_name" | "event_date" | "venue"
      >;
      coverUrl: string | null;
    }
  | {
      status: "authorized";
      event: EventRecord;
      settings: GallerySettings;
      coverUrl: string | null;
    };

const DEFAULT_SETTINGS: Omit<GallerySettings, "event_id" | "created_at" | "updated_at"> = {
  allow_original_download: true,
  allow_preview_download: true,
  allow_batch_download: true,
  allow_whatsapp_share: true,
  show_cover_banner: true,
  watermark_enabled: false,
  sort_order: "uploaded_desc",
};

export async function resolveGuestGallery(
  shareToken: string
): Promise<GuestGalleryResolution> {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    logWarn("guest_gallery_unconfigured", { reason: "Missing Supabase env credentials" });
    return { status: "not_configured" };
  }

  if (!shareToken || shareToken.length < 16) {
    return { status: "not_found" };
  }

  const admin = createSupabaseAdminClient();
  const { data: eventRow, error } = await admin
    .from("events")
    .select("*")
    .eq("share_token", shareToken)
    .maybeSingle();

  if (error || !eventRow) {
    return { status: "not_found" };
  }

  const event = eventRow as EventRecord;

  if (
    event.status === "archived" ||
    event.status === "draft" ||
    !event.guest_access_enabled ||
    event.visibility === "private"
  ) {
    return { status: "disabled", eventTitle: event.title };
  }

  if (event.expires_at && new Date(event.expires_at).getTime() <= Date.now()) {
    return {
      status: "expired",
      eventTitle: event.title,
      coupleNames: `${event.bride_name} & ${event.groom_name}`,
    };
  }

  let coverUrl: string | null = null;
  if (event.cover_image_path) {
    const { data: signedCover } = await admin.storage
      .from("event-covers")
      .createSignedUrl(event.cover_image_path, 3600);
    coverUrl = signedCover?.signedUrl ?? null;
  }

  if (event.is_pin_enabled && event.pin_hash) {
    const cookieStore = await cookies();
    const guestCookie = cookieStore.get(getGuestCookieName(event.id))?.value;
    const isUnlocked = verifyGuestSession(
      guestCookie,
      event.id,
      event.token_version
    );

    if (!isUnlocked) {
      return {
        status: "pin_required",
        event: {
          id: event.id,
          title: event.title,
          bride_name: event.bride_name,
          groom_name: event.groom_name,
          event_date: event.event_date,
          venue: event.venue,
        },
        coverUrl,
      };
    }
  }

  const { data: settingsRow } = await admin
    .from("gallery_settings")
    .select("*")
    .eq("event_id", event.id)
    .maybeSingle();

  const settings: GallerySettings = (settingsRow as GallerySettings | null) ?? {
    event_id: event.id,
    created_at: event.created_at,
    updated_at: event.updated_at,
    ...DEFAULT_SETTINGS,
  };

  return {
    status: "authorized",
    event,
    settings,
    coverUrl,
  };
}

export interface CursorPhotoPage {
  photos: GuestPhotoDTO[];
  nextCursor: string | null;
  totalReady: number;
}

export async function fetchGuestPhotosPage(params: {
  eventId: string;
  sortOrder: GallerySettings["sort_order"];
  cursor?: string | null;
  limit?: number;
}): Promise<CursorPhotoPage> {
  const limit = Math.min(Math.max(params.limit ?? 24, 1), 48);
  const admin = createSupabaseAdminClient();

  const ascending =
    params.sortOrder === "uploaded_asc" || params.sortOrder === "taken_asc";

  let query = admin
    .from("photos")
    .select("*", { count: "exact" })
    .eq("event_id", params.eventId)
    .eq("status", "ready")
    .order("created_at", { ascending })
    .order("id", { ascending })
    .limit(limit + 1);

  if (params.cursor) {
    const [cursorTs, cursorId] = params.cursor.split("|");
    if (cursorTs && cursorId) {
      const op = ascending ? "gt" : "lt";
      query = query.or(
        `created_at.${op}.${cursorTs},and(created_at.eq.${cursorTs},id.${op}.${cursorId})`
      );
    }
  }

  const { data: rows, count, error } = await query;
  if (error || !rows) {
    throw new Error(error?.message || "Failed to load gallery photographs.");
  }

  const typedRows = rows as PhotoRecord[];
  const hasMore = typedRows.length > limit;
  const pageItems = hasMore ? typedRows.slice(0, limit) : typedRows;

  // Generate short-lived signed URLs for thumbnails and previews in bulk
  const thumbPaths = pageItems
    .map((p) => p.storage_thumb_path)
    .filter((p): p is string => Boolean(p));
  const previewPaths = pageItems
    .map((p) => p.storage_preview_path)
    .filter((p): p is string => Boolean(p));

  const thumbUrlMap = new Map<string, string>();
  const previewUrlMap = new Map<string, string>();

  if (thumbPaths.length > 0) {
    const { data: signedThumbs } = await admin.storage
      .from("event-previews")
      .createSignedUrls(thumbPaths, 900);
    signedThumbs?.forEach((item) => {
      if (item.path && item.signedUrl) {
        thumbUrlMap.set(item.path, item.signedUrl);
      }
    });
  }

  if (previewPaths.length > 0) {
    const { data: signedPreviews } = await admin.storage
      .from("event-previews")
      .createSignedUrls(previewPaths, 900);
    signedPreviews?.forEach((item) => {
      if (item.path && item.signedUrl) {
        previewUrlMap.set(item.path, item.signedUrl);
      }
    });
  }

  const photos: GuestPhotoDTO[] = pageItems.map((photo) => ({
    id: photo.id,
    original_filename: photo.original_filename,
    mime_type: photo.mime_type,
    file_size_bytes: photo.file_size_bytes,
    width: photo.width,
    height: photo.height,
    is_raw_archive: photo.is_raw_archive,
    taken_at: photo.taken_at,
    created_at: photo.created_at,
    thumb_url: photo.storage_thumb_path
      ? thumbUrlMap.get(photo.storage_thumb_path) ?? null
      : null,
    preview_url: photo.storage_preview_path
      ? previewUrlMap.get(photo.storage_preview_path) ?? null
      : null,
  }));

  const last = pageItems[pageItems.length - 1];
  const nextCursor =
    hasMore && last ? `${last.created_at}|${last.id}` : null;

  return {
    photos,
    nextCursor,
    totalReady: count ?? photos.length,
  };
}
