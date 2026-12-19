import { describe, expect, it } from "vitest";
import {
  generateShareToken,
  hashIp,
  hashPin,
  signGuestSession,
  verifyGuestSession,
  verifyPin,
} from "@/lib/security/tokens";

describe("Security Tokens & PIN Hashing", () => {
  it("generates cryptographically random, unique share tokens", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateShareToken()));
    expect(tokens.size).toBe(50);
    for (const token of tokens) {
      expect(token.length).toBeGreaterThanOrEqual(40);
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("hashes and verifies gallery PINs with per-record salt via scrypt", () => {
    const hash1 = hashPin("2026");
    const hash2 = hashPin("2026");

    expect(hash1).not.toEqual(hash2);
    expect(hash1.startsWith("scrypt$")).toBe(true);
    expect(verifyPin("2026", hash1)).toBe(true);
    expect(verifyPin(" 2026 ", hash1)).toBe(true);
    expect(verifyPin("9999", hash1)).toBe(false);
    expect(verifyPin("2026", null)).toBe(false);
  });

  it("signs guest sessions bound to eventId and tokenVersion and rejects revoked versions", () => {
    const eventId = "11111111-1111-1111-1111-111111111111";
    const otherEventId = "22222222-2222-2222-2222-222222222222";

    const cookieVal = signGuestSession(eventId, 1, 3600);
    expect(verifyGuestSession(cookieVal, eventId, 1)).toBe(true);
    // Token version incremented (QR revoked) invalidates old session
    expect(verifyGuestSession(cookieVal, eventId, 2)).toBe(false);
    // Cross-event cookie cannot unlock another event
    expect(verifyGuestSession(cookieVal, otherEventId, 1)).toBe(false);
    // Tampered signature rejected
    expect(verifyGuestSession(`${cookieVal}tamper`, eventId, 1)).toBe(false);
  });

  it("rejects expired guest sessions", () => {
    const eventId = "11111111-1111-1111-1111-111111111111";
    const expired = signGuestSession(eventId, 1, -10);
    expect(verifyGuestSession(expired, eventId, 1)).toBe(false);
  });

  it("hashes IP addresses deterministically without storing plaintext IP", () => {
    const hashed = hashIp("203.0.113.42");
    expect(hashed).toHaveLength(32);
    expect(hashed).not.toContain("203.0.113.42");
  });
});
