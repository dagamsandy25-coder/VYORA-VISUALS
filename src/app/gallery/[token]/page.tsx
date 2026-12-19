import { redirect } from "next/navigation";

export default async function LegacyGalleryRedirectPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  redirect(`/g/${encodeURIComponent(token)}`);
}
