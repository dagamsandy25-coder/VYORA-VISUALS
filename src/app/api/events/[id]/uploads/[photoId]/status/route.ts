import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authorizeEventAccess } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";

const statusSchema = z.object({
  status: z.enum(["uploading", "uploaded", "failed", "cancelled"]),
  error_message: z.string().max(400).optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; photoId: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { id, photoId } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor"]);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status payload." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("photos")
    .select("id, status, storage_original_path, retry_count")
    .eq("id", photoId)
    .eq("event_id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }

  if (existing.status === "ready" && parsed.data.status !== "cancelled") {
    return NextResponse.json({ status: existing.status });
  }

  if (parsed.data.status === "cancelled" && existing.storage_original_path) {
    await admin.storage
      .from("event-originals")
      .remove([existing.storage_original_path as string]);
  }

  const nextRetry =
    parsed.data.status === "failed"
      ? ((existing.retry_count as number) ?? 0) + 1
      : existing.retry_count;

  const { data: updated, error } = await admin
    .from("photos")
    .update({
      status: parsed.data.status,
      error_message: parsed.data.error_message ?? null,
      retry_count: nextRetry,
    })
    .eq("id", photoId)
    .eq("event_id", id)
    .select("id, status")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Unable to update photo status." },
      { status: 500 }
    );
  }

  return NextResponse.json({ photo: updated });
}
