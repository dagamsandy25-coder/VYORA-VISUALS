import { NextRequest, NextResponse } from "next/server";
import {
  fetchGuestPhotosPage,
  resolveGuestGallery,
} from "@/lib/gallery/guest-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const resolved = await resolveGuestGallery(token);

  if (resolved.status === "not_configured") {
    return NextResponse.json(
      { error: "Gallery backend is not configured." },
      { status: 503 }
    );
  }
  if (resolved.status === "not_found") {
    return NextResponse.json({ error: "Gallery not found." }, { status: 404 });
  }
  if (resolved.status === "disabled") {
    return NextResponse.json(
      { error: "Gallery access is disabled." },
      { status: 403 }
    );
  }
  if (resolved.status === "expired") {
    return NextResponse.json(
      { error: "This gallery has expired." },
      { status: 410 }
    );
  }
  if (resolved.status === "pin_required") {
    return NextResponse.json(
      { error: "PIN verification required.", pinRequired: true },
      { status: 401 }
    );
  }

  const cursor = request.nextUrl.searchParams.get("cursor");
  const limit = Number(request.nextUrl.searchParams.get("limit") || 24);

  const page = await fetchGuestPhotosPage({
    eventId: resolved.event.id,
    sortOrder: resolved.settings.sort_order,
    cursor,
    limit,
  });

  return NextResponse.json(page, {
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}
