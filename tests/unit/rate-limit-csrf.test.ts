import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { checkRateLimit, resetRateLimitForTest } from "@/lib/security/rate-limit";
import { verifySameOrigin } from "@/lib/security/csrf";

describe("Rate Limiting & CSRF Origin Protection", () => {
  beforeEach(() => {
    resetRateLimitForTest();
  });

  it("enforces sliding request limit and blocks brute force attempts", () => {
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit("pin:event1:ip1", 5, 60_000).allowed).toBe(true);
    }
    const blocked = checkRateLimit("pin:event1:ip1", 5, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("rejects cross-site requests and mismatched Origin headers", () => {
    const crossSiteReq = new NextRequest("https://sandyphotoshare.example.com/api/events", {
      method: "POST",
      headers: {
        host: "sandyphotoshare.example.com",
        origin: "https://evil.attacker.test",
      },
    });
    expect(verifySameOrigin(crossSiteReq)).toBe(false);

    const sameSiteReq = new NextRequest("https://sandyphotoshare.example.com/api/events", {
      method: "POST",
      headers: {
        host: "sandyphotoshare.example.com",
        origin: "https://sandyphotoshare.example.com",
      },
    });
    expect(verifySameOrigin(sameSiteReq)).toBe(true);
  });
});
