import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedSession, writeAuditLog } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { generateShareToken, hashIp, hashPin } from "@/lib/security/tokens";
import { createEventSchema } from "@/lib/validation/schemas";
import { getClientIpFromHeaders } from "@/lib/utils";
import { logError } from "@/lib/security/logger";

export async function GET(request: NextRequest) {
  const { user } = await getAuthenticatedSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const statusFilter = request.nextUrl.searchParams.get("status");
  const admin = createSupabaseAdminClient();

  // Fetch events owned by photographer or shared via event_members
  const { data: memberRows } = await admin
    .from("event_members")
    .select("event_id, role")
    .eq("user_id", user.id);

  const memberIds = (memberRows ?? []).map((m) => m.event_id as string);
  let query = admin
    .from("events")
    .select("*")
    .order("created_at", { ascending: false });

  if (memberIds.length > 0) {
    query = query.or(
      `photographer_id.eq.${user.id},id.in.(${memberIds.join(",")})`
    );
  } else {
    query = query.eq("photographer_id", user.id);
  }

  if (statusFilter && ["draft", "active", "archived"].includes(statusFilter)) {
    query = query.eq("status", statusFilter);
  }

  const { data: events, error } = await query;
  if (error) {
    logError("events_list_failed", error, { userId: user.id });
    return NextResponse.json(
      { error: "Unable to load events." },
      { status: 500 }
    );
  }

  const eventIds = (events ?? []).map((e) => e.id as string);
  const photoCounts = new Map<string, number>();

  if (eventIds.length > 0) {
    const { data: photosMeta } = await admin
      .from("photos")
      .select("event_id")
      .in("event_id", eventIds)
      .eq("status", "ready");

    photosMeta?.forEach((row) => {
      const eid = row.event_id as string;
      photoCounts.set(eid, (photoCounts.get(eid) ?? 0) + 1);
    });
  }

  const sanitized = (events ?? []).map((evt) => {
    const { pin_hash: _omitPinHash, ...rest } = evt as Record<string, unknown>;
    void _omitPinHash;
    return {
      ...rest,
      photo_count: photoCounts.get(evt.id as string) ?? 0,
    };
  });

  return NextResponse.json({ events: sanitized });
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { user } = await getAuthenticatedSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid event payload." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const hasPin = Boolean(data.pin && data.pin.trim().length >= 4);
  const pinHash = hasPin && data.pin ? hashPin(data.pin) : null;
  const shareToken = generateShareToken(32);

  const admin = createSupabaseAdminClient();

  // Ensure a profile exists even if user registered before SQL triggers were installed
  await admin.from("profiles").upsert(
    {
      id: user.id,
      email: user.email || "",
      full_name:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : null,
      studio_name:
        typeof user.user_metadata?.studio_name === "string"
          ? user.user_metadata.studio_name
          : null,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );

  const { data: created, error } = await admin
    .from("events")
    .insert({
      photographer_id: user.id,
      title: data.title,
      bride_name: data.bride_name,
      groom_name: data.groom_name,
      event_date: data.event_date || null,
      venue: data.venue || null,
      description: data.description || null,
      share_token: shareToken,
      token_version: 1,
      pin_hash: pinHash,
      is_pin_enabled: hasPin,
      visibility: data.visibility,
      guest_access_enabled: data.guest_access_enabled,
      expires_at: data.expires_at ? new Date(data.expires_at).toISOString() : null,
      status: "active",
    })
    .select("*")
    .single();

  if (error || !created) {
    logError("event_create_failed", error, { userId: user.id });
    const isMissingSchema =
      error?.code === "PGRST205" ||
      error?.message?.includes("schema cache") ||
      error?.message?.includes("does not exist");
    return NextResponse.json(
      {
        error: isMissingSchema
          ? "Database tables are not created yet. Run supabase/migrations SQL files in Supabase SQL Editor."
          : "Unable to create event.",
      },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: user.id,
    eventId: created.id,
    action: "event.created",
    targetType: "event",
    targetId: created.id,
    metadata: { title: created.title, pinEnabled: hasPin },
    ipHash: hashIp(getClientIpFromHeaders(request.headers)),
  });

  const { pin_hash: _omitPinHash, ...safeEvent } = created as Record<
    string,
    unknown
  >;
  void _omitPinHash;
  return NextResponse.json({ event: safeEvent }, { status: 201 });
}
