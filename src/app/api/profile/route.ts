import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedSession, writeAuditLog } from "@/lib/auth/guards";
import { verifySameOrigin } from "@/lib/security/csrf";
import { profileUpdateSchema } from "@/lib/validation/schemas";

export async function GET() {
  const { user, profile } = await getAuthenticatedSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  return NextResponse.json({ profile });
}

export async function PATCH(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { user, supabase } = await getAuthenticatedSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid profile details." },
      { status: 400 }
    );
  }

  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.full_name,
      studio_name: parsed.data.studio_name,
      phone: parsed.data.phone || null,
      default_expiry_days: parsed.data.default_expiry_days,
    })
    .eq("id", user.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Unable to update profile." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: user.id,
    action: "profile.updated",
    targetType: "profile",
    targetId: user.id,
  });

  return NextResponse.json({ profile: updated });
}
