/**
 * Cấu hình site dùng chung: origin tuyệt đối + môi trường triển khai.
 * Pure/edge-safe: không import `next/*`, không đọc DOM.
 */

const FALLBACK_ORIGIN = "https://inntech-club.vercel.app";

export type SiteEnvironment = "production" | "preview" | "development";

const ENVIRONMENTS: ReadonlySet<string> = new Set([
  "production",
  "preview",
  "development",
]);

/** Kiểm tra origin: https tuyệt đối, không path/query/hash/credential. */
export function parseSiteOrigin(
  raw: string | undefined,
  fallback: string = FALLBACK_ORIGIN,
): string {
  const value = raw?.trim();
  if (!value) return fallback;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `SITE_ORIGIN không hợp lệ: "${value}" — cần URL tuyệt đối https://...`,
    );
  }

  if (url.protocol !== "https:") {
    throw new Error(
      `SITE_ORIGIN phải dùng https:// (nhận "${url.protocol}") — nhận "${value}"`,
    );
  }
  if (url.username || url.password) {
    throw new Error("SITE_ORIGIN không được chứa credential.");
  }
  if (url.search || url.hash) {
    throw new Error("SITE_ORIGIN không được chứa query hoặc hash.");
  }
  if (url.pathname !== "/") {
    throw new Error("SITE_ORIGIN không được chứa path.");
  }

  /* `origin` đã tự bỏ trailing slash. */
  return url.origin;
}

export function resolveSiteEnv(input: {
  SITE_ENV?: string;
  VERCEL_ENV?: string;
  NODE_ENV?: string;
}): SiteEnvironment {
  const explicit = input.SITE_ENV?.trim();
  if (explicit) {
    if (!ENVIRONMENTS.has(explicit)) {
      throw new Error(
        `SITE_ENV không hợp lệ: "${explicit}" — chỉ nhận production|preview|development.`,
      );
    }
    return explicit as SiteEnvironment;
  }

  const vercel = input.VERCEL_ENV?.trim();
  if (vercel) {
    if (!ENVIRONMENTS.has(vercel)) {
      throw new Error(
        `VERCEL_ENV không hợp lệ: "${vercel}" — chỉ nhận production|preview|development.`,
      );
    }
    return vercel as SiteEnvironment;
  }

  return input.NODE_ENV === "production" ? "production" : "development";
}

export const siteOrigin = parseSiteOrigin(process.env.SITE_ORIGIN);

export const siteEnv: SiteEnvironment = resolveSiteEnv({
  SITE_ENV: process.env.SITE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NODE_ENV: process.env.NODE_ENV,
});

export const isProductionSite = siteEnv === "production";

/** URL tuyệt đối cho path nội bộ bắt đầu bằng "/". */
export function absoluteUrl(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error(`absoluteUrl chỉ nhận path nội bộ bắt đầu "/" — nhận "${path}"`);
  }
  if (path === "/") return siteOrigin;
  return `${siteOrigin}${path}`;
}
