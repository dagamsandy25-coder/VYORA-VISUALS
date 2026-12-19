import { NextRequest, NextResponse } from "next/server";
import { authorizeEventAccess, writeAuditLog } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { generateShareToken, hashIp } from "@/lib/security/tokens";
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
  const auth = await authorizeEventAccess(id, ["owner"]);
  if (!auth.ok) return auth.response;

  const newToken = generateShareToken(32);
  const nextVersion = auth.context.event.token_version + 1;

  const admin = createSupabaseAdminClient();
  const { data: updated, error } = await admin
    .from("events")
    .update({
      share_token: newToken,
      token_version: nextVersion,
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error || !updated) {
    logError("event_token_regenerate_failed", error, { eventId: id });
    return NextResponse.json(
      { error: "Unable to regenerate gallery access token." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: auth.context.userId,
    eventId: id,
    action: "event.token_regenerated",
    targetType: "event",
    targetId: id,
    metadata: { token_version: nextVersion },
    ipHash: hashIp(getClientIpFromHeaders(request.headers)),
  });

  const { pin_hash: _omitPinHash, ...safeEvent } = updated as Record<
    string,
    unknown
  >;
  void _omitPinHash;
  return NextResponse.json({ event: safeEvent });
}
