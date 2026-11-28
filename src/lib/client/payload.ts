/**
 * Client-side payload helpers (Wave 3B).
 * Pure, không đọc env, không network — mirror FIELD_BOUNDS trong
 * `src/lib/server/validation.ts`. Server vẫn là nguồn xác thực cuối cùng.
 */

export const REQUEST_KINDS = ["mentor", "marketplace", "business", "library"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];

export type RequestFormConfig = { kind: RequestKind; form: string };

export const REQUEST_FORM_CONFIG: Record<string, RequestFormConfig> = {
  "mentor-request": { kind: "mentor", form: "mentor-request" },
  "marketplace-request": { kind: "marketplace", form: "marketplace-request" },
  "business-contact": { kind: "business", form: "business-contact" },
  "library-suggestion": { kind: "library", form: "library-suggestion" },
};

export const REQUEST_KIND_LABEL: Record<RequestKind, string> = {
  mentor: "Mentor",
  marketplace: "Marketplace",
  business: "Business Connect",
  library: "Kho tài liệu",
};

type Bound = { min: number; max: number; required: boolean };

const bound = (min: number, max: number, required: boolean): Bound => ({
  min,
  max,
  required,
});

export const FIELD_BOUNDS: Record<RequestKind, Record<string, Bound>> = {
  mentor: {
    name: bound(1, 120, true),
    email: bound(3, 254, true),
    project: bound(1, 160, true),
    goals: bound(1, 2000, true),
    time: bound(0, 120, false),
  },
  marketplace: {
    name: bound(1, 120, true),
    email: bound(3, 254, true),
    productType: bound(1, 80, true),
    budget: bound(0, 80, false),
    description: bound(1, 2000, true),
  },
  business: {
    company: bound(1, 160, true),
    contactName: bound(1, 120, true),
    email: bound(3, 254, true),
    need: bound(1, 80, true),
    message: bound(1, 2000, true),
  },
  library: {
    hoTen: bound(1, 120, true),
    email: bound(3, 254, true),
    monHoc: bound(1, 160, true),
    hocKy: bound(1, 40, true),
    link: bound(0, 2048, false),
    ghiChu: bound(0, 2000, false),
  },
};

export const APPLICATION_BOUNDS = {
  campaignSlug: bound(1, 80, true),
  name: bound(1, 120, true),
  email: bound(3, 254, true),
  motivation: bound(1, 2000, true),
} as const;

const EMAIL_LOCAL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

/** Mirror `isValidEmail` (server) để UX báo sớm; server vẫn quyết định. */
export function isEmailLike(value: string): boolean {
  const email = value.trim();
  if (email.length < 3 || email.length > 254) return false;
  const at = email.indexOf("@");
  if (at <= 0 || at !== email.lastIndexOf("@")) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length < 1 || local.length > 64) return false;
  if (!EMAIL_LOCAL_PATTERN.test(local)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }
  const labels = domain.split(".");
  if (labels.length < 2) return false;
  return labels.every(
    (label) => label.length > 0 && label.length <= 63 && EMAIL_DOMAIN_LABEL.test(label),
  );
}

export type FormValues = Record<string, string>;

function trimmed(value: string | undefined): string {
  return (value ?? "").trim();
}

/**
 * Payload đúng allowlist `POST /api/requests`:
 * kind + các field của kind + consent + honeypot (chỉ khi người dùng điền).
 * Không gửi `form` — server tự suy ra từ kind (W3A contract).
 */
export function buildRequestPayload(
  kind: RequestKind,
  values: FormValues,
  options: { consent: boolean; website?: string },
): Record<string, unknown> {
  const payload: Record<string, unknown> = { kind };
  const bounds = FIELD_BOUNDS[kind];

  for (const field of Object.keys(bounds)) {
    const value = trimmed(values[field]);
    if (value === "" && !bounds[field].required) continue;
    payload[field] = value;
  }

  if (options.consent) payload.consent = true;
  const website = trimmed(options.website);
  if (website !== "") payload.website = website;
  return payload;
}

/** Payload đúng allowlist `POST /api/applications`. */
export function buildApplicationPayload(
  campaignSlug: string,
  values: FormValues,
  options: { consent: boolean; website?: string },
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    campaignSlug: trimmed(campaignSlug),
    name: trimmed(values.name),
    email: trimmed(values.email),
    motivation: trimmed(values.motivation),
  };
  if (options.consent) payload.consent = true;
  const website = trimmed(options.website);
  if (website !== "") payload.website = website;
  return payload;
}

/** JSON ổn định (field được dựng theo thứ tự cố định ở trên). */
export function fingerprintPayload(payload: unknown): string {
  return JSON.stringify(payload);
}

const KEY_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";

function fallbackKey(): string {
  const bytes = new Uint8Array(32);
  const cryptoObject = globalThis.crypto;
  if (cryptoObject && typeof cryptoObject.getRandomValues === "function") {
    cryptoObject.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  let key = "";
  for (const byte of bytes) {
    key += KEY_ALPHABET[byte % KEY_ALPHABET.length];
  }
  return key;
}

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

/** UUID (36 ký tự) hoặc chuỗi base64url 32 ký tự — đều khớp pattern server. */
export function newIdempotencyKey(): string {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
    return cryptoObject.randomUUID();
  }
  return fallbackKey();
}

export type IdempotencyState = { key: string; fingerprint: string };

/**
 * Giữ key khi payload không đổi → retry mạng/5xx/503 là replay an toàn.
 * Payload đổi → key mới. Success phải gọi `null` để xoá state.
 */
export function resolveIdempotency(
  previous: IdempotencyState | null,
  payload: unknown,
  generate: () => string = newIdempotencyKey,
): { state: IdempotencyState; reused: boolean } {
  const fingerprint = fingerprintPayload(payload);
  if (previous && previous.fingerprint === fingerprint) {
    return { state: previous, reused: true };
  }
  return { state: { key: generate(), fingerprint }, reused: false };
}

/** Fallback luôn hiện (kể cả trước hydration) — không phải success path. */
export function buildMailtoLink(
  to: string,
  subject: string,
  fields: readonly { name: string; label: string }[],
  values: FormValues,
): string {
  const lines = fields.map(
    (field) => `${field.label}: ${trimmed(values[field.name])}`,
  );
  lines.push("", `Gửi từ website INNTECH CLUB — ${subject}`);
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    lines.join("\n"),
  )}`;
}
