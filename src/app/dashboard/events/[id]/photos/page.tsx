import { notFound } from "next/navigation";
import { authorizeEventAccess } from "@/lib/auth/guards";
import { PhotoUploadManager } from "@/components/photo-upload-manager";

export default async function EventPhotosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const auth = await authorizeEventAccess(id, ["owner", "editor", "viewer"]);
  if (!auth.ok) {
    notFound();
  }

  return (
    <PhotoUploadManager
      eventId={auth.context.event.id}
      eventTitle={auth.context.event.title}
    />
  );
}
