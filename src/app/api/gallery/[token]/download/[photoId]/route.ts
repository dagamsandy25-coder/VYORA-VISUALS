import { NextRequest, NextResponse } from "next/server";
import { resolveGuestGallery } from "@/lib/gallery/guest-service";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashIp } from "@/lib/security/tokens";
import { getClientIpFromHeaders, sanitizeFilename } from "@/lib/utils";
import type { PhotoRecord } from "@/types/database";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string; photoId: string }> }
) {
  const { token, photoId } = await params;
  const resolved = await resolveGuestGallery(token);

  if (resolved.status !== "authorized") {
    return NextResponse.json(
      { error: "You are not authorized to download from this gallery." },
      { status: 403 }
    );
  }

  const variant =
    request.nextUrl.searchParams.get("variant") === "preview"
      ? "preview"
      : "original";

  if (variant === "original" && !resolved.settings.allow_original_download) {
    return NextResponse.json(
      { error: "Original resolution downloads are disabled for this gallery." },
      { status: 403 }
    );
  }

  if (variant === "preview" && !resolved.settings.allow_preview_download) {
    return NextResponse.json(
      { error: "Preview downloads are disabled for this gallery." },
      { status: 403 }
    );
  }

  const admin = createSupabaseAdminClient();
  // Strictly enforce photo.event_id === resolved.event.id
  const { data: photoRow } = await admin
    .from("photos")
    .select("*")
    .eq("id", photoId)
    .eq("event_id", resolved.event.id)
    .eq("status", "ready")
    .maybeSingle();

  if (!photoRow) {
    return NextResponse.json(
      { error: "Photograph not found in this gallery." },
      { status: 404 }
    );
  }

  const photo = photoRow as PhotoRecord;
  const usePreview =
    variant === "preview" && !photo.is_raw_archive && Boolean(photo.storage_preview_path);
  const bucket = usePreview ? "event-previews" : "event-originals";
  const path = usePreview
    ? (photo.storage_preview_path as string)
    : photo.storage_original_path;

  const downloadFilename = usePreview
    ? `${sanitizeFilename(photo.original_filename.replace(/\.[^.]+$/, ""))}.webp`
    : sanitizeFilename(photo.original_filename);

  const { data: signed, error } = await admin.storage
    .from(bucket)
    .createSignedUrl(path, 120, {
      download: downloadFilename,
    });

  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "Unable to create temporary download link." },
      { status: 500 }
    );
  }

  await admin.from("download_logs").insert({
    event_id: resolved.event.id,
    photo_id: photo.id,
    download_type: usePreview ? "single_preview" : "single_original",
    actor_type: "guest",
    ip_hash: hashIp(getClientIpFromHeaders(request.headers)),
    user_agent: request.headers.get("user-agent")?.slice(0, 250) ?? null,
    bytes_served: photo.file_size_bytes,
  });

  if (request.nextUrl.searchParams.get("redirect") === "1") {
    return NextResponse.redirect(signed.signedUrl);
  }

  return NextResponse.json({
    downloadUrl: signed.signedUrl,
    filename: downloadFilename,
  });
}
