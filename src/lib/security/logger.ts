const REDACTED_KEYS = new Set([
  "pin",
  "pin_hash",
  "password",
  "token",
  "share_token",
  "cookie",
  "authorization",
  "service_role",
  "supabase_service_role_key",
  "guest_session_secret",
]);

function redactObject(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactObject);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactObject(v);
      }
    }
    return out;
  }
  return value;
}

export function logInfo(event: string, meta?: Record<string, unknown>) {
  console.info(
    JSON.stringify({
      level: "info",
      event,
      ts: new Date().toISOString(),
      ...(meta ? (redactObject(meta) as Record<string, unknown>) : {}),
    })
  );
}

export function logWarn(event: string, meta?: Record<string, unknown>) {
  console.warn(
    JSON.stringify({
      level: "warn",
      event,
      ts: new Date().toISOString(),
      ...(meta ? (redactObject(meta) as Record<string, unknown>) : {}),
    })
  );
}

export function logError(
  event: string,
  error: unknown,
  meta?: Record<string, unknown>
) {
  let errMessage = "Unknown error";
  if (error instanceof Error) {
    errMessage = error.message;
  } else if (error && typeof error === "object" && "message" in error) {
    const code = "code" in error ? ` (${String((error as { code?: unknown }).code)})` : "";
    errMessage = `${String((error as { message?: unknown }).message)}${code}`;
  } else if (error !== undefined && error !== null) {
    errMessage = String(error);
  }
  console.error(
    JSON.stringify({
      level: "error",
      event,
      error: errMessage,
      ts: new Date().toISOString(),
      ...(meta ? (redactObject(meta) as Record<string, unknown>) : {}),
    })
  );
}
