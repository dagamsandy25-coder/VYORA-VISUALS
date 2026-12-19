import { NextRequest, NextResponse } from "next/server";
import { resolveGuestGallery } from "@/lib/gallery/guest-service";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sanitizeFilename } from "@/lib/utils";
import type { ZipJob } from "@/types/database";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string; jobId: string }> }
) {
  const { token, jobId } = await params;
  const resolved = await resolveGuestGallery(token);
  if (resolved.status !== "authorized") {
    return NextResponse.json(
      { error: "Unauthorized gallery access." },
      { status: 403 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: jobRow } = await admin
    .from("zip_jobs")
    .select("*")
    .eq("id", jobId)
    .eq("event_id", resolved.event.id)
    .maybeSingle();

  if (!jobRow) {
    return NextResponse.json({ error: "ZIP job not found." }, { status: 404 });
  }

  const job = jobRow as ZipJob;
  let downloadUrl: string | null = null;

  if (job.status === "ready" && job.storage_zip_path) {
    if (job.expires_at && new Date(job.expires_at).getTime() <= Date.now()) {
      await admin
        .from("zip_jobs")
        .update({ status: "expired" })
        .eq("id", job.id);
      return NextResponse.json({
        job: { ...job, status: "expired" },
        downloadUrl: null,
      });
    }

    const archiveName = `${sanitizeFilename(
      `${resolved.event.bride_name}-${resolved.event.groom_name}-photos`
    ).replace(/\s+/g, "-")}.zip`;

    const { data: signed } = await admin.storage
      .from("event-archives")
      .createSignedUrl(job.storage_zip_path, 300, {
        download: archiveName,
      });
    downloadUrl = signed?.signedUrl ?? null;
  }

  return NextResponse.json({ job, downloadUrl });
}
