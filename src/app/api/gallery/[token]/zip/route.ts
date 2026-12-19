import { after, NextRequest, NextResponse } from "next/server";
import { resolveGuestGallery } from "@/lib/gallery/guest-service";
import { processZipJob } from "@/lib/gallery/zip-worker";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { hashIp } from "@/lib/security/tokens";
import { zipRequestSchema } from "@/lib/validation/schemas";
import { getClientIpFromHeaders } from "@/lib/utils";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const { token } = await params;
  const resolved = await resolveGuestGallery(token);
  if (resolved.status !== "authorized") {
    return NextResponse.json(
      { error: "Unauthorized gallery access." },
      { status: 403 }
    );
  }

  if (!resolved.settings.allow_batch_download) {
    return NextResponse.json(
      { error: "Batch downloads are disabled for this gallery." },
      { status: 403 }
    );
  }

  const ipHash = hashIp(getClientIpFromHeaders(request.headers));
  const rate = checkRateLimit(`zip:${resolved.event.id}:${ipHash}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many archive requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = zipRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid ZIP selection." },
      { status: 400 }
    );
  }

  if (
    parsed.data.variant === "original" &&
    !resolved.settings.allow_original_download
  ) {
    return NextResponse.json(
      { error: "Original resolution downloads are disabled for this gallery." },
      { status: 403 }
    );
  }

  const admin = createSupabaseAdminClient();
  // Strictly verify selected photos belong to this event
  const { data: validPhotos } = await admin
    .from("photos")
    .select("id")
    .eq("event_id", resolved.event.id)
    .eq("status", "ready")
    .in("id", parsed.data.photo_ids);

  const validIds = (validPhotos ?? []).map((p) => p.id as string);
  if (validIds.length === 0) {
    return NextResponse.json(
      { error: "No eligible photographs found in this gallery." },
      { status: 404 }
    );
  }

  const { data: job, error } = await admin
    .from("zip_jobs")
    .insert({
      event_id: resolved.event.id,
      requested_by_type: "guest",
      photo_ids: validIds,
      variant: parsed.data.variant,
      status: "queued",
      total_files: validIds.length,
      processed_files: 0,
    })
    .select("*")
    .single();

  if (error || !job) {
    return NextResponse.json(
      { error: "Unable to queue ZIP download job." },
      { status: 500 }
    );
  }

  after(async () => {
    await processZipJob(job.id as string, ipHash);
  });

  return NextResponse.json({ job }, { status: 202 });
}
