import "server-only";
import fs from "fs";
import fsp from "fs/promises";
import os from "os";
import path from "path";
import archiver from "archiver";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logError, logWarn } from "@/lib/security/logger";
import { sanitizeFilename } from "@/lib/utils";
import type { PhotoRecord, ZipJob } from "@/types/database";

const ZIP_BATCH_CONCURRENCY = 3;

export async function cleanupExpiredZipArchives() {
  try {
    const admin = createSupabaseAdminClient();
    const { data: expired } = await admin
      .from("zip_jobs")
      .select("id, storage_zip_path")
      .eq("status", "ready")
      .lt("expires_at", new Date().toISOString())
      .limit(20);

    if (!expired || expired.length === 0) return;

    const paths = expired
      .map((j) => j.storage_zip_path as string | null)
      .filter((p): p is string => Boolean(p));

    if (paths.length > 0) {
      await admin.storage.from("event-archives").remove(paths);
    }

    await admin
      .from("zip_jobs")
      .update({ status: "expired", storage_zip_path: null })
      .in(
        "id",
        expired.map((j) => j.id as string)
      );
  } catch (error) {
    logWarn("zip_cleanup_failed", {
      reason: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function processZipJob(jobId: string, ipHash?: string | null) {
  const admin = createSupabaseAdminClient();
  const tmpFile = path.join(os.tmpdir(), `sps-zip-${jobId}.zip`);

  try {
    await cleanupExpiredZipArchives();

    const { data: locked, error: lockErr } = await admin
      .from("zip_jobs")
      .update({ status: "processing" })
      .eq("id", jobId)
      .eq("status", "queued")
      .select("*")
      .maybeSingle();

    if (lockErr || !locked) return;
    const job = locked as ZipJob;

    const { data: photos, error: photosErr } = await admin
      .from("photos")
      .select("*")
      .eq("event_id", job.event_id)
      .eq("status", "ready")
      .in("id", job.photo_ids);

    if (photosErr || !photos || photos.length === 0) {
      throw new Error("No valid photographs found for archive.");
    }

    const typedPhotos = photos as PhotoRecord[];

    await new Promise<void>(async (resolve, reject) => {
      const output = fs.createWriteStream(tmpFile);
      const archive = archiver("zip", { zlib: { level: 5 } });

      output.on("close", () => resolve());
      output.on("error", (err) => reject(err));
      archive.on("error", (err) => reject(err));

      archive.pipe(output);

      const usedNames = new Map<string, number>();
      const uniqueEntryName = (filename: string) => {
        const clean = sanitizeFilename(filename);
        const count = usedNames.get(clean) ?? 0;
        usedNames.set(clean, count + 1);
        if (count === 0) return clean;
        const dot = clean.lastIndexOf(".");
        if (dot > 0) {
          return `${clean.slice(0, dot)}-${count}${clean.slice(dot)}`;
        }
        return `${clean}-${count}`;
      };

      let processedCount = 0;

      try {
        for (let i = 0; i < typedPhotos.length; i += ZIP_BATCH_CONCURRENCY) {
          const batch = typedPhotos.slice(i, i + ZIP_BATCH_CONCURRENCY);

          const downloadedBatch = await Promise.all(
            batch.map(async (photo) => {
              const usePreview =
                job.variant === "preview" &&
                !photo.is_raw_archive &&
                Boolean(photo.storage_preview_path);

              const bucket = usePreview ? "event-previews" : "event-originals";
              const objectPath = usePreview
                ? (photo.storage_preview_path as string)
                : photo.storage_original_path;

              const { data: blob, error: dlErr } = await admin.storage
                .from(bucket)
                .download(objectPath);

              if (dlErr || !blob) {
                throw new Error(`Failed reading ${photo.original_filename}`);
              }

              const buf = Buffer.from(await blob.arrayBuffer());
              const entryBase = usePreview
                ? `${photo.original_filename.replace(/\.[^.]+$/, "")}.webp`
                : photo.original_filename;

              return {
                name: uniqueEntryName(entryBase),
                buf,
              };
            })
          );

          for (const entry of downloadedBatch) {
            archive.append(entry.buf, { name: entry.name });
            processedCount += 1;
          }

          await admin
            .from("zip_jobs")
            .update({ processed_files: processedCount })
            .eq("id", jobId);
        }

        await archive.finalize();
      } catch (err) {
        archive.abort();
        reject(err);
      }
    });

    const stats = await fsp.stat(tmpFile);
    const storageZipPath = `${job.event_id}/${jobId}.zip`;
    const zipBuffer = await fsp.readFile(tmpFile);

    const { error: uploadErr } = await admin.storage
      .from("event-archives")
      .upload(storageZipPath, zipBuffer, {
        contentType: "application/zip",
        upsert: true,
      });

    if (uploadErr) {
      throw new Error("Unable to store generated ZIP archive.");
    }

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await admin
      .from("zip_jobs")
      .update({
        status: "ready",
        processed_files: typedPhotos.length,
        storage_zip_path: storageZipPath,
        file_size_bytes: stats.size,
        expires_at: expiresAt,
      })
      .eq("id", jobId);

    await admin.from("download_logs").insert({
      event_id: job.event_id,
      photo_id: null,
      download_type: "batch_zip",
      actor_type: job.requested_by_type,
      actor_id: job.requested_by_id,
      ip_hash: ipHash ?? null,
      bytes_served: stats.size,
    });
  } catch (error) {
    logError("zip_job_failed", error, { jobId });
    await admin
      .from("zip_jobs")
      .update({
        status: "failed",
        error_message:
          error instanceof Error
            ? error.message.slice(0, 300)
            : "Failed to build ZIP archive.",
      })
      .eq("id", jobId);
  } finally {
    await fsp.unlink(tmpFile).catch(() => {});
  }
}
