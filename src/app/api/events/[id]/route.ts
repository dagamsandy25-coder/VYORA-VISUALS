import { NextRequest, NextResponse } from "next/server";
import { authorizeEventAccess, writeAuditLog } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { hashIp, hashPin } from "@/lib/security/tokens";
import { updateEventSchema } from "@/lib/validation/schemas";
import { getClientIpFromHeaders } from "@/lib/utils";
import { logError } from "@/lib/security/logger";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor", "viewer"]);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseAdminClient();
  let coverUrl: string | null = null;
  if (auth.context.event.cover_image_path) {
    const { data } = await admin.storage
      .from("event-covers")
      .createSignedUrl(auth.context.event.cover_image_path, 3600);
    coverUrl = data?.signedUrl ?? null;
  }

  const { data: members } = await admin
    .from("event_members")
    .select("id, event_id, user_id, role, created_at, profiles:user_id(email, full_name, studio_name)")
    .eq("event_id", id);

  const { pin_hash: _omitPinHash, ...safeEvent } = auth.context.event;
  void _omitPinHash;

  return NextResponse.json({
    event: safeEvent,
    settings: auth.context.settings,
    role: auth.context.role,
    coverUrl,
    members: members ?? [],
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor"]);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = updateEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid event update payload." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const eventUpdates: Record<string, unknown> = {};

  if (data.title !== undefined) eventUpdates.title = data.title;
  if (data.bride_name !== undefined) eventUpdates.bride_name = data.bride_name;
  if (data.groom_name !== undefined) eventUpdates.groom_name = data.groom_name;
  if (data.event_date !== undefined) eventUpdates.event_date = data.event_date || null;
  if (data.venue !== undefined) eventUpdates.venue = data.venue || null;
  if (data.description !== undefined) eventUpdates.description = data.description || null;
  if (data.visibility !== undefined) eventUpdates.visibility = data.visibility;
  if (data.guest_access_enabled !== undefined) {
    eventUpdates.guest_access_enabled = data.guest_access_enabled;
  }
  if (data.status !== undefined) eventUpdates.status = data.status;
  if (data.expires_at !== undefined) {
    eventUpdates.expires_at = data.expires_at
      ? new Date(data.expires_at).toISOString()
      : null;
  }

  if (data.clear_pin) {
    eventUpdates.pin_hash = null;
    eventUpdates.is_pin_enabled = false;
  } else if (data.pin && data.pin.trim().length >= 4) {
    eventUpdates.pin_hash = hashPin(data.pin);
    eventUpdates.is_pin_enabled = true;
  } else if (data.is_pin_enabled !== undefined) {
    if (data.is_pin_enabled && !auth.context.event.pin_hash) {
      return NextResponse.json(
        { error: "Provide a 4–16 character PIN before enabling PIN protection." },
        { status: 400 }
      );
    }
    eventUpdates.is_pin_enabled = data.is_pin_enabled;
  }

  const admin = createSupabaseAdminClient();
  let updatedEvent = auth.context.event;

  if (Object.keys(eventUpdates).length > 0) {
    const { data: updatedRow, error } = await admin
      .from("events")
      .update(eventUpdates)
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updatedRow) {
      logError("event_update_failed", error, { eventId: id });
      return NextResponse.json(
        { error: "Unable to update event." },
        { status: 500 }
      );
    }
    updatedEvent = updatedRow as typeof updatedEvent;
  }

  let updatedSettings = auth.context.settings;
  if (data.gallery_settings) {
    const { data: settingsRow, error: settingsError } = await admin
      .from("gallery_settings")
      .upsert(
        {
          event_id: id,
          ...data.gallery_settings,
        },
        { onConflict: "event_id" }
      )
      .select("*")
      .single();

    if (settingsError) {
      logError("gallery_settings_update_failed", settingsError, { eventId: id });
      return NextResponse.json(
        { error: "Unable to update gallery settings." },
        { status: 500 }
      );
    }
    updatedSettings = settingsRow as typeof updatedSettings;
  }

  await writeAuditLog({
    actorId: auth.context.userId,
    eventId: id,
    action: "event.updated",
    targetType: "event",
    targetId: id,
    metadata: {
      fields: Object.keys(eventUpdates),
      settingsUpdated: Boolean(data.gallery_settings),
    },
    ipHash: hashIp(getClientIpFromHeaders(request.headers)),
  });

  const { pin_hash: _omitPinHash, ...safeEvent } = updatedEvent;
  void _omitPinHash;
  return NextResponse.json({ event: safeEvent, settings: updatedSettings });
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id } = await params;
  const auth = await authorizeEventAccess(id, ["owner"]);
  if (!auth.ok) return auth.response;

  const admin = createSupabaseAdminClient();

  // Clean up storage objects belonging to this event across private buckets
  const { data: photos } = await admin
    .from("photos")
    .select("storage_original_path, storage_preview_path, storage_thumb_path")
    .eq("event_id", id);

  const originalPaths = (photos ?? [])
    .map((p) => p.storage_original_path as string | null)
    .filter((p): p is string => Boolean(p));
  const previewPaths = (photos ?? [])
    .flatMap((p) => [
      p.storage_preview_path as string | null,
      p.storage_thumb_path as string | null,
    ])
    .filter((p): p is string => Boolean(p));

  if (originalPaths.length > 0) {
    await admin.storage.from("event-originals").remove(originalPaths);
  }
  if (previewPaths.length > 0) {
    await admin.storage.from("event-previews").remove(previewPaths);
  }
  if (auth.context.event.cover_image_path) {
    await admin.storage
      .from("event-covers")
      .remove([auth.context.event.cover_image_path]);
  }

  await writeAuditLog({
    actorId: auth.context.userId,
    eventId: id,
    action: "event.deleted",
    targetType: "event",
    targetId: id,
    metadata: { title: auth.context.event.title },
    ipHash: hashIp(getClientIpFromHeaders(request.headers)),
  });

  const { error } = await admin.from("events").delete().eq("id", id);
  if (error) {
    logError("event_delete_failed", error, { eventId: id });
    return NextResponse.json(
      { error: "Unable to delete event." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
