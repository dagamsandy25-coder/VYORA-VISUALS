import "server-only";
import crypto from "crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

/**
 * Generates a cryptographically secure, unpredictable gallery share token
 * with 256 bits of entropy encoded as URL-safe base64url.
 */
export function generateShareToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

/**
 * Hashes a gallery PIN using scrypt with a unique 16-byte random salt.
 * Output format: scrypt$<saltHex>$<derivedHex>
 */
export function hashPin(pin: string): string {
  const normalized = pin.trim();
  if (normalized.length < 4 || normalized.length > 16) {
    throw new Error("PIN must be between 4 and 16 characters.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(normalized, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    })
    .toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifies a gallery PIN against a stored scrypt hash in constant time.
 */
export function verifyPin(pin: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derived = crypto.scryptSync(pin.trim(), salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export interface GuestSessionPayload {
  eventId: string;
  tokenVersion: number;
  exp: number;
}

function getGuestSecret(): string {
  const secret = process.env.GUEST_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "GUEST_SESSION_SECRET must be configured with at least 32 characters."
    );
  }
  return secret;
}

export function getGuestCookieName(eventId: string): string {
  return `sps_guest_${eventId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/**
 * Signs an HttpOnly guest session payload bound to both eventId and tokenVersion,
 * so regenerating the share token invalidates all existing guest sessions.
 */
export function signGuestSession(
  eventId: string,
  tokenVersion: number,
  ttlSeconds = 60 * 60 * 12
): string {
  const payload: GuestSessionPayload = {
    eventId,
    tokenVersion,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getGuestSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

/**
 * Verifies a guest session cookie signature, expiration, eventId, and tokenVersion.
 */
export function verifyGuestSession(
  cookieValue: string | undefined,
  expectedEventId: string,
  expectedTokenVersion: number
): boolean {
  if (!cookieValue) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return false;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getGuestSecret())
    .update(encoded)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return false;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as GuestSessionPayload;

    if (
      payload.eventId !== expectedEventId ||
      payload.tokenVersion !== expectedTokenVersion ||
      typeof payload.exp !== "number"
    ) {
      return false;
    }

    return payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT || "sandy-photo-share-salt";
  return crypto
    .createHmac("sha256", salt)
    .update(ip)
    .digest("hex")
    .slice(0, 32);
}
