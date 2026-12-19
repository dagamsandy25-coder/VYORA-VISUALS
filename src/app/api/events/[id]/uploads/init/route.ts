import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { authorizeEventAccess } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/tokens";
import { initUploadSchema } from "@/lib/validation/schemas";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  isRawFilename,
} from "@/lib/uploads/file-validation";
import { getClientIpFromHeaders, sanitizeFilename } from "@/lib/utils";
import { logError } from "@/lib/security/logger";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor"]);
  if (!auth.ok) return auth.response;

  const ipHash = hashIp(getClientIpFromHeaders(request.headers));
  const rate = checkRateLimit(`upload_init:${auth.context.userId}:${ipHash}`, 250, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Upload rate limit reached. Please pause briefly and retry." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = initUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid upload request." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const isRaw = isRawFilename(data.filename);
  if (!isRaw && !ALLOWED_IMAGE_MIME_TYPES.has(data.mime_type.toLowerCase())) {
    return NextResponse.json(
      {
        error:
          "Unsupported file format. Accepted formats: JPEG, PNG, WebP, or camera RAW archives.",
      },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();

  // Duplicate detection per event via SHA-256
  if (!data.replace_photo_id) {
    const { data: existing } = await admin
      .from("photos")
      .select("id, original_filename, status")
      .eq("event_id", id)
      .eq("sha256_hash", data.sha256_hash.toLowerCase())
      .neq("status", "cancelled")
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        {
          error: `Duplicate photograph detected (matches "${existing.original_filename}").`,
          duplicate: true,
          existingPhotoId: existing.id,
        },
        { status: 409 }
      );
    }
  }

  // Create or reuse upload batch
  let batchId = data.batch_id || null;
  if (!batchId) {
    const { data: newBatch, error: batchError } = await admin
      .from("upload_batches")
      .insert({
        event_id: id,
        created_by: auth.context.userId,
        total_files: 1,
        status: "active",
      })
      .select("id")
      .single();

    if (batchError || !newBatch) {
      return NextResponse.json(
        { error: "Unable to initialize upload batch." },
        { status: 500 }
      );
    }
    batchId = newBatch.id as string;
  }

  const photoId = data.replace_photo_id || crypto.randomUUID();
  const safeName = sanitizeFilename(data.filename).replace(/\s+/g, "_");
  const storageOriginalPath = `${id}/${photoId}/${Date.now()}-${safeName}`;

  if (data.replace_photo_id) {
    const { data: existingPhoto } = await admin
      .from("photos")
      .select("*")
      .eq("id", data.replace_photo_id)
      .eq("event_id", id)
      .maybeSingle();

    if (!existingPhoto) {
      return NextResponse.json(
        { error: "Target photograph to replace was not found in this event." },
        { status: 404 }
      );
    }

    const pathsToClean = [
      existingPhoto.storage_preview_path as string | null,
      existingPhoto.storage_thumb_path as string | null,
    ].filter((p): p is string => Boolean(p));

    if (existingPhoto.storage_original_path) {
      await admin.storage
        .from("event-originals")
        .remove([existingPhoto.storage_original_path as string]);
    }
    if (pathsToClean.length > 0) {
      await admin.storage.from("event-previews").remove(pathsToClean);
    }

    const { error: updateErr } = await admin
      .from("photos")
      .update({
        batch_id: batchId,
        uploaded_by: auth.context.userId,
        original_filename: data.filename,
        mime_type: data.mime_type,
        file_size_bytes: data.file_size_bytes,
        width: data.width ?? null,
        height: data.height ?? null,
        sha256_hash: data.sha256_hash.toLowerCase(),
        storage_original_path: storageOriginalPath,
        storage_preview_path: null,
        storage_thumb_path: null,
        is_raw_archive: isRaw,
        status: "queued",
        error_message: null,
        taken_at: data.taken_at ?? null,
      })
      .eq("id", photoId)
      .eq("event_id", id);

    if (updateErr) {
      logError("photo_replace_init_failed", updateErr, { eventId: id, photoId });
      return NextResponse.json(
        { error: "Unable to prepare photograph replacement." },
        { status: 500 }
      );
    }
  } else {
    const { error: insertErr } = await admin.from("photos").insert({
      id: photoId,
      event_id: id,
      batch_id: batchId,
      uploaded_by: auth.context.userId,
      original_filename: data.filename,
      mime_type: data.mime_type,
      file_size_bytes: data.file_size_bytes,
      width: data.width ?? null,
      height: data.height ?? null,
      sha256_hash: data.sha256_hash.toLowerCase(),
      storage_original_path: storageOriginalPath,
      is_raw_archive: isRaw,
      status: "queued",
      taken_at: data.taken_at ?? null,
    });

    if (insertErr) {
      logError("photo_insert_failed", insertErr, { eventId: id });
      return NextResponse.json(
        { error: "Unable to create upload record." },
        { status: 500 }
      );
    }
  }

  const { data: signedUpload, error: signedErr } = await admin.storage
    .from("event-originals")
    .createSignedUploadUrl(storageOriginalPath);

  if (signedErr || !signedUpload) {
    logError("signed_upload_url_failed", signedErr, { eventId: id, photoId });
    await admin
      .from("photos")
      .update({ status: "failed", error_message: "Unable to allocate storage URL." })
      .eq("id", photoId);

    return NextResponse.json(
      { error: "Unable to issue direct-to-storage upload credentials." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    photoId,
    batchId,
    storagePath: storageOriginalPath,
    signedUploadUrl: signedUpload.signedUrl,
    uploadToken: signedUpload.token,
  });
}
