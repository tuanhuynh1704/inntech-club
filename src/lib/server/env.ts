/**
 * Server-only environment access (Wave 3A).
 *
 * Nguyên tắc:
 * - Không throw ở module load: thiếu env thì build vẫn pass, API trả 503.
 * - Không log giá trị, không expose sang client.
 * - Đọc env tại thời điểm gọi để test/runtime override hoạt động.
 */

import { resolveSiteEnv, type SiteEnvironment } from "@/lib/site";

const read = (name: string): string | undefined => {
  const value = process.env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
};

function parseHttpOrigin(raw: string): { origin: string; secure: boolean } | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/") return null;

  const localHost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol === "https:") return { origin: url.origin, secure: true };
  if (url.protocol === "http:" && localHost) return { origin: url.origin, secure: false };
  return null;
}

function parseSupabaseUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const parsed = parseHttpOrigin(raw);
  if (!parsed) return null;
  return parsed.origin;
}

export type SupabaseConfig = {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
};

/** Lazy: trả null nếu thiếu/không hợp lệ; không throw. */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = parseSupabaseUrl(read("SUPABASE_URL"));
  const anonKey = read("SUPABASE_ANON_KEY");
  const serviceRoleKey = read("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) return null;
  return { url, anonKey, serviceRoleKey };
}

export type ResendConfig = { apiKey: string; from: string };

export function getResendConfig(): ResendConfig | null {
  const apiKey = read("RESEND_API_KEY");
  const from = read("RESEND_FROM");
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

export function getAdminNotifyTo(): string | null {
  return read("ADMIN_NOTIFY_TO") ?? null;
}

/** Email delivery cần cả Resend và hộp thư admin. */
export function isEmailConfigured(): boolean {
  return getResendConfig() !== null && getAdminNotifyTo() !== null;
}

export function getCronSecret(): string | null {
  return read("CRON_SECRET") ?? null;
}

export function getTrustedProxy(): "vercel" | null {
  return read("TRUSTED_PROXY") === "vercel" ? "vercel" : null;
}

export function getRuntimeEnvironment(): SiteEnvironment {
  return resolveSiteEnv({
    SITE_ENV: process.env.SITE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    NODE_ENV: process.env.NODE_ENV,
  });
}

export function isProductionRuntime(): boolean {
  return getRuntimeEnvironment() === "production";
}

/** APP_ORIGINS: comma-separated exact origin. Entry lỗi bị bỏ qua (fail closed). */
export function getAppOrigins(): string[] {
  const raw = read("APP_ORIGINS");
  if (!raw) return [];
  const origins = new Set<string>();
  for (const part of raw.split(",")) {
    const parsed = parseHttpOrigin(part.trim());
    if (parsed) origins.add(parsed.origin);
  }
  return [...origins];
}

export type OriginPolicy = {
  production: boolean;
  allowedOrigins: readonly string[];
};

export function getOriginPolicy(): OriginPolicy {
  return {
    production: isProductionRuntime(),
    allowedOrigins: getAppOrigins(),
  };
}

export const SESSION_COOKIE_NAME = "__Host-inntech_admin";
export const CSRF_COOKIE_NAME = "__Host-inntech_csrf";
