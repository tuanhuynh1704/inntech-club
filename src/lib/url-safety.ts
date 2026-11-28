/**
 * Chỉ cho phép href nội bộ hoặc scheme an toàn. Dùng cho registry "Đã lưu"
 * vì dữ liệu có thể đến từ localStorage do người dùng/extension sửa.
 */
export type SafeHref = {
  href: string;
  external: boolean;
};

const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const INTERNAL_BASE = "https://inntech.invalid";

export function resolveSafeHref(raw: string | null | undefined): SafeHref | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value || CONTROL_RE.test(value) || value.includes("\\")) return null;

  if (value.startsWith("/")) {
    if (value.startsWith("//")) return null;
    try {
      const url = new URL(value, INTERNAL_BASE);
      if (url.origin !== INTERNAL_BASE) return null;
    } catch {
      return null;
    }
    return { href: value, external: false };
  }

  try {
    const url = new URL(value);
    if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;
    if (url.username || url.password) return null;
    return {
      href: value,
      external: url.protocol === "http:" || url.protocol === "https:",
    };
  } catch {
    return null;
  }
}
