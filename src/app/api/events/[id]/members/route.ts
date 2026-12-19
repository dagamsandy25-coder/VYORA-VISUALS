import { NextRequest, NextResponse } from "next/server";
import { authorizeEventAccess, writeAuditLog } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { inviteMemberSchema } from "@/lib/validation/schemas";
import { hashIp } from "@/lib/security/tokens";
import { getClientIpFromHeaders } from "@/lib/utils";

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

  const body = await request.json().catch(() => null);
  const parsed = inviteMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid collaborator request." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, email, full_name, studio_name")
    .ilike("email", parsed.data.email)
    .maybeSingle();

  if (!targetProfile) {
    return NextResponse.json(
      { error: "No registered photographer found with that email address." },
      { status: 404 }
    );
  }

  if (targetProfile.id === auth.context.event.photographer_id) {
    return NextResponse.json(
      { error: "The event owner already has full access." },
      { status: 400 }
    );
  }

  const { data: member, error } = await admin
    .from("event_members")
    .upsert(
      {
        event_id: id,
        user_id: targetProfile.id,
        role: parsed.data.role,
        invited_by: auth.context.userId,
      },
      { onConflict: "event_id,user_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Unable to add collaborator." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: auth.context.userId,
    eventId: id,
    action: "event.member_added",
    targetType: "event_member",
    targetId: targetProfile.id,
    metadata: { role: parsed.data.role },
    ipHash: hashIp(getClientIpFromHeaders(request.headers)),
  });

  return NextResponse.json({
    member: {
      ...member,
      profiles: {
        email: targetProfile.email,
        full_name: targetProfile.full_name,
        studio_name: targetProfile.studio_name,
      },
    },
  });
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

  const memberId = request.nextUrl.searchParams.get("memberId");
  if (!memberId) {
    return NextResponse.json({ error: "memberId is required." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("event_members")
    .delete()
    .eq("id", memberId)
    .eq("event_id", id);

  if (error) {
    return NextResponse.json(
      { error: "Unable to remove collaborator." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: auth.context.userId,
    eventId: id,
    action: "event.member_removed",
    targetType: "event_member",
    targetId: memberId,
    ipHash: hashIp(getClientIpFromHeaders(request.headers)),
  });

  return NextResponse.json({ ok: true });
}
