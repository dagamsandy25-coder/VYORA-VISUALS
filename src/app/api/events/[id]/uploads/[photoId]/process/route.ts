import { NextRequest, NextResponse } from "next/server";
import { authorizeEventAccess, writeAuditLog } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { detectImageSignature } from "@/lib/uploads/file-validation";
import { processImageBuffer } from "@/lib/uploads/image-processor";
import { logError } from "@/lib/security/logger";
import type { PhotoRecord } from "@/types/database";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; photoId: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id, photoId } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor"]);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseAdminClient();

  // Atomic state transition to prevent duplicate concurrent processing
  const { data: lockedRow, error: lockError } = await admin
    .from("photos")
    .update({ status: "processing", error_message: null })
    .eq("id", photoId)
    .eq("event_id", id)
    .in("status", ["queued", "uploading", "uploaded", "failed"])
    .select("*")
    .maybeSingle();

  if (lockError) {
    logError("photo_lock_failed", lockError, { eventId: id, photoId });
    return NextResponse.json(
      { error: "Unable to start image processing." },
      { status: 500 }
    );
  }

  if (!lockedRow) {
    const { data: current } = await admin
      .from("photos")
      .select("id, status, storage_thumb_path, storage_preview_path")
      .eq("id", photoId)
      .eq("event_id", id)
      .maybeSingle();

    if (!current) {
      return NextResponse.json({ error: "Photo not found." }, { status: 404 });
    }
    return NextResponse.json({
      photo: current,
      alreadyProcessed: current.status === "ready",
    });
  }

  const photo = lockedRow as PhotoRecord;

  try {
    const { data: fileBlob, error: downloadErr } = await admin.storage
      .from("event-originals")
      .download(photo.storage_original_path);

    if (downloadErr || !fileBlob) {
      throw new Error("Original uploaded file could not be read from storage.");
    }

    const originalBuffer = Buffer.from(await fileBlob.arrayBuffer());

    if (photo.is_raw_archive) {
      const detected = detectImageSignature(
        new Uint8Array(originalBuffer.subarray(0, 64)),
        photo.original_filename
      );
      if (!detected.valid || detected.kind !== "raw_archive") {
        await admin.storage
          .from("event-originals")
          .remove([photo.storage_original_path]);
        throw new Error(
          detected.valid ? "Unexpected image format for RAW archive." : detected.reason
        );
      }

      const { data: readyRaw, error: readyRawErr } = await admin
        .from("photos")
        .update({
          status: "ready",
          file_size_bytes: originalBuffer.byteLength,
          error_message: null,
        })
        .eq("id", photoId)
        .eq("event_id", id)
        .select("*")
        .single();

      if (readyRawErr) throw readyRawErr;

      return NextResponse.json({ photo: readyRaw });
    }

    const processed = await processImageBuffer(
      originalBuffer,
      photo.original_filename
    );

    const thumbPath = `${id}/thumbs/${photoId}.webp`;
    const previewPath = `${id}/previews/${photoId}.webp`;

    const [thumbUpload, previewUpload] = await Promise.all([
      admin.storage.from("event-previews").upload(thumbPath, processed.thumbnailBuffer, {
        contentType: "image/webp",
        upsert: true,
      }),
      admin.storage.from("event-previews").upload(previewPath, processed.previewBuffer, {
        contentType: "image/webp",
        upsert: true,
      }),
    ]);

    if (thumbUpload.error || previewUpload.error) {
      throw new Error("Failed to store optimized WebP previews.");
    }

    const { data: readyPhoto, error: updateErr } = await admin
      .from("photos")
      .update({
        status: "ready",
        mime_type: processed.mimeType,
        width: processed.width,
        height: processed.height,
        file_size_bytes: originalBuffer.byteLength,
        storage_thumb_path: thumbPath,
        storage_preview_path: previewPath,
        error_message: null,
      })
      .eq("id", photoId)
      .eq("event_id", id)
      .select("*")
      .single();

    if (updateErr || !readyPhoto) {
      throw new Error("Unable to finalize processed photo record.");
    }

    await writeAuditLog({
      actorId: auth.context.userId,
      eventId: id,
      action: "photo.processed",
      targetType: "photo",
      targetId: photoId,
      metadata: {
        width: processed.width,
        height: processed.height,
        bytes: originalBuffer.byteLength,
      },
    });

    const { data: signedThumb } = await admin.storage
      .from("event-previews")
      .createSignedUrl(thumbPath, 900);

    return NextResponse.json({
      photo: {
        ...readyPhoto,
        thumb_url: signedThumb?.signedUrl ?? null,
      },
    });
  } catch (error) {
    const safeMessage =
      error instanceof Error
        ? error.message
        : "Image processing failed. Retry processing.";

    logError("photo_processing_failed", error, { eventId: id, photoId });

    await admin
      .from("photos")
      .update({
        status: "failed",
        error_message: safeMessage.slice(0, 350),
        retry_count: (photo.retry_count ?? 0) + 1,
      })
      .eq("id", photoId)
      .eq("event_id", id);

    return NextResponse.json({ error: safeMessage }, { status: 422 });
  }
}
