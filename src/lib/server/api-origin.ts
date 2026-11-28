/**
 * Origin / CSRF-adjacent request guard (Wave 3A).
 * APP_ORIGINS là exact origin list; không CORS, không wildcard.
 */

import { ApiError } from "@/lib/server/api-errors";
import type { OriginPolicy } from "@/lib/server/env";

type HeaderGetter = { get(name: string): string | null };

function forbiddenOrigin(message: string): ApiError {
  return new ApiError(403, "forbidden_origin", message);
}

/** Chỉ nhận origin thuần (không path/query/hash/credential). */
export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/") return null;
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  return url.origin;
}

function isLocalDevelopmentOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  return (
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  );
}

export function isOriginAllowed(origin: string, policy: OriginPolicy): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  if (policy.allowedOrigins.includes(normalized)) {
    if (!policy.production) return true;
    return normalized.startsWith("https://");
  }

  if (!policy.production) return isLocalDevelopmentOrigin(normalized);
  return false;
}

/**
 * POST bắt buộc Origin; nếu Sec-Fetch-Site có mặt phải là same-origin.
 * Admin login bắt buộc cả hai (requireFetchSite).
 */
export function assertPostOrigin(
  headers: HeaderGetter,
  policy: OriginPolicy,
  options?: { requireFetchSite?: boolean },
): void {
  const origin = headers.get("origin");
  if (!origin) {
    throw forbiddenOrigin("Thiếu Origin.");
  }
  if (!isOriginAllowed(origin, policy)) {
    throw forbiddenOrigin("Origin không được phép.");
  }

  const fetchSite = headers.get("sec-fetch-site");
  if (fetchSite) {
    if (fetchSite.toLowerCase() !== "same-origin") {
      throw forbiddenOrigin("Sec-Fetch-Site không hợp lệ.");
    }
  } else if (options?.requireFetchSite) {
    throw forbiddenOrigin("Thiếu Sec-Fetch-Site.");
  }
}
