import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { authorizeEventAccess, writeAuditLog } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { detectImageSignature } from "@/lib/uploads/file-validation";
import { hashIp } from "@/lib/security/tokens";
import { getClientIpFromHeaders } from "@/lib/utils";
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

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Cover image file is required." }, { status: 400 });
  }

  if (file.size > 20 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Cover image must be under 20 MB." },
      { status: 400 }
    );
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const detected = detectImageSignature(
    new Uint8Array(rawBuffer.subarray(0, 64)),
    file.name
  );

  if (!detected.valid || detected.kind !== "image") {
    return NextResponse.json(
      { error: "Cover must be a valid JPEG, PNG, or WebP photograph." },
      { status: 400 }
    );
  }

  try {
    const optimizedCover = await sharp(rawBuffer)
      .rotate()
      .keepIccProfile()
      .resize({ width: 2200, height: 1400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();

    const objectPath = `${id}/cover-${Date.now()}.webp`;
    const admin = createSupabaseAdminClient();

    const { error: uploadError } = await admin.storage
      .from("event-covers")
      .upload(objectPath, optimizedCover, {
        contentType: "image/webp",
        upsert: true,
      });

    if (uploadError) {
      throw uploadError;
    }

    if (auth.context.event.cover_image_path) {
      await admin.storage
        .from("event-covers")
        .remove([auth.context.event.cover_image_path]);
    }

    const { error: updateError } = await admin
      .from("events")
      .update({ cover_image_path: objectPath })
      .eq("id", id);

    if (updateError) {
      throw updateError;
    }

    const { data: signed } = await admin.storage
      .from("event-covers")
      .createSignedUrl(objectPath, 3600);

    await writeAuditLog({
      actorId: auth.context.userId,
      eventId: id,
      action: "event.cover_updated",
      targetType: "event",
      targetId: id,
      ipHash: hashIp(getClientIpFromHeaders(request.headers)),
    });

    return NextResponse.json({
      cover_image_path: objectPath,
      coverUrl: signed?.signedUrl ?? null,
    });
  } catch (error) {
    logError("cover_upload_failed", error, { eventId: id });
    return NextResponse.json(
      { error: "Unable to process cover photograph." },
      { status: 500 }
    );
  }
}
