import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  getGuestCookieName,
  hashIp,
  signGuestSession,
  verifyPin,
} from "@/lib/security/tokens";
import { pinVerifySchema } from "@/lib/validation/schemas";
import { getClientIpFromHeaders } from "@/lib/utils";
import { writeAuditLog } from "@/lib/auth/guards";
import type { EventRecord } from "@/types/database";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { token } = await params;
  const body = await request.json().catch(() => null);
  const parsed = pinVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Enter a valid PIN." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: eventRow } = await admin
    .from("events")
    .select("*")
    .eq("share_token", token)
    .maybeSingle();

  if (!eventRow) {
    return NextResponse.json({ error: "Gallery not found." }, { status: 404 });
  }

  const event = eventRow as EventRecord;
  if (
    event.status === "archived" ||
    event.status === "draft" ||
    !event.guest_access_enabled ||
    event.visibility === "private"
  ) {
    return NextResponse.json(
      { error: "This gallery is currently unavailable." },
      { status: 403 }
    );
  }

  if (event.expires_at && new Date(event.expires_at).getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "This gallery has expired." },
      { status: 410 }
    );
  }

  const ipHash = hashIp(getClientIpFromHeaders(request.headers));
  const rate = checkRateLimit(
    `pin_verify:${event.id}:${ipHash}`,
    5,
    15 * 60 * 1000
  );

  if (!rate.allowed) {
    await writeAuditLog({
      eventId: event.id,
      action: "gallery.pin_rate_limited",
      targetType: "event",
      targetId: event.id,
      ipHash,
    });

    return NextResponse.json(
      {
        error: `Too many incorrect PIN attempts. Please wait ${Math.ceil(
          rate.retryAfterSeconds / 60
        )} minute(s) before trying again.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const valid = verifyPin(parsed.data.pin, event.pin_hash);
  if (!valid) {
    await writeAuditLog({
      eventId: event.id,
      action: "gallery.pin_failed",
      targetType: "event",
      targetId: event.id,
      ipHash,
    });
    return NextResponse.json(
      {
        error: "Incorrect gallery PIN. Please check with your event host or photographer.",
      },
      { status: 401 }
    );
  }

  const sessionToken = signGuestSession(event.id, event.token_version);
  const response = NextResponse.json({ ok: true });

  response.cookies.set(getGuestCookieName(event.id), sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}
