import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { hashPin } from "@/lib/security/tokens";
import { resetRateLimitForTest } from "@/lib/security/rate-limit";

const mockCookiesGet = vi.fn();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: mockCookiesGet,
    getAll: () => [],
    set: vi.fn(),
  }),
}));

const mockGetUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: mockGetUser },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null }),
        }),
      }),
    }),
  }),
}));

const mockEventsByToken = new Map<string, Record<string, unknown>>();
const mockEventsById = new Map<string, Record<string, unknown>>();
const mockPhotosById = new Map<string, Record<string, unknown>>();
const mockMembers: Array<{ event_id: string; user_id: string; role: string }> = [];

function buildMockAdmin() {
  return {
    from: (table: string) => {
      if (table === "events") {
        return {
          select: () => ({
            eq: (col: string, val: unknown) => ({
              maybeSingle: async () => {
                if (col === "share_token") {
                  return { data: mockEventsByToken.get(String(val)) ?? null, error: null };
                }
                if (col === "id") {
                  return { data: mockEventsById.get(String(val)) ?? null, error: null };
                }
                return { data: null, error: null };
              },
            }),
          }),
        };
      }

      if (table === "event_members") {
        return {
          select: () => ({
            eq: (col1: string, val1: string) => ({
              eq: (_col2: string, val2: string) => ({
                maybeSingle: async () => ({
                  data:
                    mockMembers.find(
                      (m) =>
                        (col1 === "event_id" && m.event_id === val1 && m.user_id === val2) ||
                        (col1 === "user_id" && m.user_id === val1 && m.event_id === val2)
                    ) ?? null,
                }),
              }),
            }),
          }),
        };
      }

      if (table === "gallery_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  allow_original_download: true,
                  allow_preview_download: true,
                  allow_batch_download: true,
                  allow_whatsapp_share: true,
                  show_cover_banner: true,
                  watermark_enabled: false,
                  sort_order: "uploaded_desc",
                },
              }),
            }),
          }),
        };
      }

      if (table === "photos") {
        return {
          select: () => {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq: (col: string, val: unknown) => {
                filters[col] = val;
                return chain;
              },
              neq: () => chain,
              maybeSingle: async () => {
                if (filters.sha256_hash) {
                  for (const photo of mockPhotosById.values()) {
                    if (
                      photo.event_id === filters.event_id &&
                      photo.sha256_hash === filters.sha256_hash
                    ) {
                      return { data: photo };
                    }
                  }
                  return { data: null };
                }
                const photo = mockPhotosById.get(String(filters.id));
                if (
                  photo &&
                  (!filters.event_id || photo.event_id === filters.event_id) &&
                  (!filters.status || photo.status === filters.status)
                ) {
                  return { data: photo };
                }
                return { data: null };
              },
            };
            return chain;
          },
          insert: async () => ({ error: null }),
        };
      }

      return {
        insert: async () => ({ error: null }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null }),
          }),
        }),
      };
    },
    storage: {
      from: () => ({
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: `https://storage.example.test/${path}?sig=ok` },
          error: null,
        }),
        createSignedUploadUrl: async (path: string) => ({
          data: {
            signedUrl: `https://storage.example.test/upload/${path}`,
            token: "upload-token",
          },
          error: null,
        }),
      }),
    },
  };
}

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => buildMockAdmin(),
}));

describe("API Security & Integration Behavior", () => {
  const eventAId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const eventBId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const tokenA = "token-event-a-secure-random-1234567890";
  const expiredToken = "token-expired-secure-random-1234567890";
  const pinToken = "token-pin-protected-secure-random-1234";

  beforeEach(() => {
    resetRateLimitForTest();
    mockCookiesGet.mockReset();
    mockGetUser.mockReset();
    mockEventsByToken.clear();
    mockEventsById.clear();
    mockPhotosById.clear();

    const eventA = {
      id: eventAId,
      photographer_id: "owner-1",
      title: "Event A Wedding",
      bride_name: "Aaradhya",
      groom_name: "Vikram",
      share_token: tokenA,
      token_version: 1,
      pin_hash: null,
      is_pin_enabled: false,
      visibility: "link_only",
      guest_access_enabled: true,
      expires_at: null,
      status: "active",
    };

    const expiredEvent = {
      ...eventA,
      id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
      share_token: expiredToken,
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    };

    const pinEvent = {
      ...eventA,
      id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
      share_token: pinToken,
      is_pin_enabled: true,
      pin_hash: hashPin("7788"),
    };

    mockEventsByToken.set(tokenA, eventA);
    mockEventsById.set(eventAId, eventA);
    mockEventsByToken.set(expiredToken, expiredEvent);
    mockEventsByToken.set(pinToken, pinEvent);

    mockPhotosById.set("11111111-1111-1111-1111-111111111111", {
      id: "11111111-1111-1111-1111-111111111111",
      event_id: eventAId,
      original_filename: "a-moment.jpg",
      file_size_bytes: 1024000,
      sha256_hash: "a".repeat(64),
      storage_original_path: `${eventAId}/p1/a-moment.jpg`,
      storage_preview_path: `${eventAId}/previews/p1.webp`,
      is_raw_archive: false,
      status: "ready",
    });

    mockPhotosById.set("22222222-2222-2222-2222-222222222222", {
      id: "22222222-2222-2222-2222-222222222222",
      event_id: eventBId,
      original_filename: "b-private.jpg",
      file_size_bytes: 1024000,
      sha256_hash: "b".repeat(64),
      storage_original_path: `${eventBId}/p2/b-private.jpg`,
      storage_preview_path: `${eventBId}/previews/p2.webp`,
      is_raw_archive: false,
      status: "ready",
    });
  });

  it("blocks cross-event photo downloads even with a valid Event A gallery token", async () => {
    const { GET } = await import(
      "@/app/api/gallery/[token]/download/[photoId]/route"
    );

    const req = new NextRequest(
      `https://sandyphotoshare.example.com/api/gallery/${tokenA}/download/22222222-2222-2222-2222-222222222222`
    );
    const res = await GET(req, {
      params: Promise.resolve({
        token: tokenA,
        photoId: "22222222-2222-2222-2222-222222222222",
      }),
    });

    expect(res.status).toBe(404);
  });

  it("allows downloading a ready photo belonging to the authorized event", async () => {
    const { GET } = await import(
      "@/app/api/gallery/[token]/download/[photoId]/route"
    );

    const req = new NextRequest(
      `https://sandyphotoshare.example.com/api/gallery/${tokenA}/download/11111111-1111-1111-1111-111111111111`
    );
    const res = await GET(req, {
      params: Promise.resolve({
        token: tokenA,
        photoId: "11111111-1111-1111-1111-111111111111",
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.downloadUrl).toContain(eventAId);
    expect(body.filename).toBe("a-moment.jpg");
  });

  it("returns 410 Gone for expired galleries", async () => {
    const { GET } = await import("@/app/api/gallery/[token]/photos/route");

    const req = new NextRequest(
      `https://sandyphotoshare.example.com/api/gallery/${expiredToken}/photos`
    );
    const res = await GET(req, {
      params: Promise.resolve({ token: expiredToken }),
    });

    expect(res.status).toBe(410);
  });

  it("sets HttpOnly signed cookie on valid PIN and rate limits after 5 wrong attempts", async () => {
    const { POST } = await import("@/app/api/gallery/[token]/verify-pin/route");

    for (let i = 0; i < 5; i++) {
      const badReq = new NextRequest(
        `https://sandyphotoshare.example.com/api/gallery/${pinToken}/verify-pin`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            host: "sandyphotoshare.example.com",
            origin: "https://sandyphotoshare.example.com",
          },
          body: JSON.stringify({ pin: "0000" }),
        }
      );
      const badRes = await POST(badReq, {
        params: Promise.resolve({ token: pinToken }),
      });
      expect(badRes.status).toBe(401);
    }

    const lockedReq = new NextRequest(
      `https://sandyphotoshare.example.com/api/gallery/${pinToken}/verify-pin`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "sandyphotoshare.example.com",
          origin: "https://sandyphotoshare.example.com",
        },
        body: JSON.stringify({ pin: "7788" }),
      }
    );
    const lockedRes = await POST(lockedReq, {
      params: Promise.resolve({ token: pinToken }),
    });
    expect(lockedRes.status).toBe(429);

    resetRateLimitForTest();
    const validReq = new NextRequest(
      `https://sandyphotoshare.example.com/api/gallery/${pinToken}/verify-pin`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "sandyphotoshare.example.com",
          origin: "https://sandyphotoshare.example.com",
        },
        body: JSON.stringify({ pin: "7788" }),
      }
    );
    const validRes = await POST(validReq, {
      params: Promise.resolve({ token: pinToken }),
    });
    expect(validRes.status).toBe(200);
    const setCookie = validRes.headers.get("set-cookie") || "";
    expect(setCookie.toLowerCase()).toContain("httponly");
  });

  it("enforces photographer ownership on event access and duplicate detection on upload init", async () => {
    const { GET } = await import("@/app/api/events/[id]/route");
    const { POST: initUpload } = await import(
      "@/app/api/events/[id]/uploads/init/route"
    );

    // Unauthenticated rejected
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
    const unauthRes = await GET(
      new NextRequest(`https://sandyphotoshare.example.com/api/events/${eventAId}`),
      { params: Promise.resolve({ id: eventAId }) }
    );
    expect(unauthRes.status).toBe(401);

    // Non-owner photographer rejected with 403
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "intruder-999" } },
      error: null,
    });
    const forbiddenRes = await GET(
      new NextRequest(`https://sandyphotoshare.example.com/api/events/${eventAId}`),
      { params: Promise.resolve({ id: eventAId }) }
    );
    expect(forbiddenRes.status).toBe(403);

    // Owner duplicate SHA-256 rejected with 409
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "owner-1" } },
      error: null,
    });
    const dupReq = new NextRequest(
      `https://sandyphotoshare.example.com/api/events/${eventAId}/uploads/init`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          host: "sandyphotoshare.example.com",
          origin: "https://sandyphotoshare.example.com",
        },
        body: JSON.stringify({
          filename: "a-moment.jpg",
          mime_type: "image/jpeg",
          file_size_bytes: 1024000,
          sha256_hash: "a".repeat(64),
        }),
      }
    );
    const dupRes = await initUpload(dupReq, {
      params: Promise.resolve({ id: eventAId }),
    });
    expect(dupRes.status).toBe(409);
    const dupJson = await dupRes.json();
    expect(dupJson.duplicate).toBe(true);
  });
});
