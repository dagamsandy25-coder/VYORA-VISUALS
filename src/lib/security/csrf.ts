import { NextRequest } from "next/server";

/**
 * Verifies same-origin for state-changing requests (CSRF defense-in-depth).
 * Allows requests without Origin only when Sec-Fetch-Site is 'same-origin' or absent in non-browser tests.
 */
export function verifySameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const secFetchSite = request.headers.get("sec-fetch-site");

  if (secFetchSite && secFetchSite === "cross-site") {
    return false;
  }

  if (!origin) {
    // Allow non-browser / same-origin fetch when Origin header is omitted
    return true;
  }

  try {
    const originUrl = new URL(origin);
    if (host && originUrl.host === host) {
      return true;
    }
    const configuredUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (configuredUrl) {
      const appHost = new URL(configuredUrl).host;
      if (originUrl.host === appHost) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}
