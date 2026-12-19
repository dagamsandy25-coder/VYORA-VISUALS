import "server-only";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logWarn } from "@/lib/security/logger";
import type {
  EventMemberRole,
  EventRecord,
  GallerySettings,
  Profile,
} from "@/types/database";

export async function getAuthenticatedSession() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { user: null, profile: null, supabase };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return {
    user,
    profile: (profile as Profile | null) ?? null,
    supabase,
  };
}

export async function requirePageUser() {
  const session = await getAuthenticatedSession();
  if (!session.user) {
    redirect("/login");
  }
  return {
    user: session.user,
    profile: session.profile,
    supabase: session.supabase,
  };
}

export interface AuthorizedEventContext {
  userId: string;
  role: EventMemberRole;
  event: EventRecord;
  settings: GallerySettings | null;
}

/**
 * Server-side authorization check for event access.
 * Never trusts client-supplied ownership.
 */
export async function authorizeEventAccess(
  eventId: string,
  allowedRoles: EventMemberRole[] = ["owner", "editor", "viewer"]
): Promise<
  | { ok: true; context: AuthorizedEventContext }
  | { ok: false; response: NextResponse }
> {
  const session = await getAuthenticatedSession();
  if (!session.user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: event, error: eventError } = await admin
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle();

  if (eventError || !event) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Event not found." }, { status: 404 }),
    };
  }

  const typedEvent = event as EventRecord;
  let resolvedRole: EventMemberRole | null = null;

  if (typedEvent.photographer_id === session.user.id) {
    resolvedRole = "owner";
  } else {
    const { data: member } = await admin
      .from("event_members")
      .select("role")
      .eq("event_id", eventId)
      .eq("user_id", session.user.id)
      .maybeSingle();

    if (member?.role) {
      resolvedRole = member.role as EventMemberRole;
    }
  }

  if (!resolvedRole || !allowedRoles.includes(resolvedRole)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "You do not have permission to access this event." },
        { status: 403 }
      ),
    };
  }

  const { data: settings } = await admin
    .from("gallery_settings")
    .select("*")
    .eq("event_id", eventId)
    .maybeSingle();

  return {
    ok: true,
    context: {
      userId: session.user.id,
      role: resolvedRole,
      event: typedEvent,
      settings: (settings as GallerySettings | null) ?? null,
    },
  };
}

export async function writeAuditLog(params: {
  actorId?: string | null;
  eventId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  ipHash?: string | null;
}) {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      actor_id: params.actorId ?? null,
      event_id: params.eventId ?? null,
      action: params.action,
      target_type: params.targetType,
      target_id: params.targetId ?? null,
      metadata: params.metadata ?? {},
      ip_hash: params.ipHash ?? null,
    });
  } catch (error) {
    logWarn("audit_log_insert_failed", {
      action: params.action,
      reason: error instanceof Error ? error.message : "unknown",
    });
  }
}
