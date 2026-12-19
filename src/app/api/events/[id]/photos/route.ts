import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authorizeEventAccess, writeAuditLog } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import type { PhotoRecord } from "@/types/database";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor", "viewer"]);
  if (!auth.ok) return auth.response;

  const status = request.nextUrl.searchParams.get("status");
  const limit = Math.min(
    Math.max(Number(request.nextUrl.searchParams.get("limit") || 48), 1),
    100
  );
  const cursor = request.nextUrl.searchParams.get("cursor");

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("photos")
    .select("*", { count: "exact" })
    .eq("event_id", id)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);

  if (status && ["queued", "uploading", "uploaded", "processing", "ready", "failed"].includes(status)) {
    query = query.eq("status", status);
  }

  if (cursor) {
    const [cursorTs, cursorId] = cursor.split("|");
    if (cursorTs && cursorId) {
      query = query.or(
        `created_at.lt.${cursorTs},and(created_at.eq.${cursorTs},id.lt.${cursorId})`
      );
    }
  }

  const { data: rows, count, error } = await query;
  if (error || !rows) {
    return NextResponse.json(
      { error: "Unable to load event photographs." },
      { status: 500 }
    );
  }

  const typedRows = rows as PhotoRecord[];
  const hasMore = typedRows.length > limit;
  const items = hasMore ? typedRows.slice(0, limit) : typedRows;

  const thumbPaths = items
    .map((p) => p.storage_thumb_path)
    .filter((p): p is string => Boolean(p));

  const thumbMap = new Map<string, string>();
  if (thumbPaths.length > 0) {
    const { data: signed } = await admin.storage
      .from("event-previews")
      .createSignedUrls(thumbPaths, 900);
    signed?.forEach((entry) => {
      if (entry.path && entry.signedUrl) {
        thumbMap.set(entry.path, entry.signedUrl);
      }
    });
  }

  const last = items[items.length - 1];
  return NextResponse.json({
    photos: items.map((p) => ({
      ...p,
      thumb_url: p.storage_thumb_path
        ? thumbMap.get(p.storage_thumb_path) ?? null
        : null,
    })),
    total: count ?? items.length,
    nextCursor: hasMore && last ? `${last.created_at}|${last.id}` : null,
  });
}

const deleteSchema = z.object({
  photoIds: z.array(z.string().uuid()).min(1).max(100),
});

export async function DELETE(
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
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Select valid photographs to remove." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: rows } = await admin
    .from("photos")
    .select("id, storage_original_path, storage_preview_path, storage_thumb_path")
    .eq("event_id", id)
    .in("id", parsed.data.photoIds);

  if (!rows || rows.length === 0) {
    return NextResponse.json({ error: "Photographs not found." }, { status: 404 });
  }

  const originalPaths = rows
    .map((r) => r.storage_original_path as string | null)
    .filter((p): p is string => Boolean(p));
  const previewPaths = rows
    .flatMap((r) => [
      r.storage_preview_path as string | null,
      r.storage_thumb_path as string | null,
    ])
    .filter((p): p is string => Boolean(p));

  if (originalPaths.length > 0) {
    await admin.storage.from("event-originals").remove(originalPaths);
  }
  if (previewPaths.length > 0) {
    await admin.storage.from("event-previews").remove(previewPaths);
  }

  const { error } = await admin
    .from("photos")
    .delete()
    .eq("event_id", id)
    .in(
      "id",
      rows.map((r) => r.id as string)
    );

  if (error) {
    return NextResponse.json(
      { error: "Unable to delete selected photographs." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: auth.context.userId,
    eventId: id,
    action: "photos.deleted",
    targetType: "photo",
    metadata: { count: rows.length },
  });

  return NextResponse.json({ deleted: rows.length });
}
