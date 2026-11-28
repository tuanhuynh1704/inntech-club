/**
 * Client transport (Wave 3B): fetch JSON same-origin, envelope lỗi W3A.
 * Đây là nơi duy nhất trong client bundle chứa `fetch(` — component chỉ gọi
 * wrapper. Không log token/PII.
 */

export type ApiFieldIssue = {
  field: string;
  code: string;
  message: string;
};

export type ApiFailure = {
  status: number; // 0 = lỗi mạng/không đọc được response
  code: string;
  message: string;
  fields?: ApiFieldIssue[];
  retryAfterSeconds?: number;
};

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; error: ApiFailure };

const NETWORK_ERROR: ApiFailure = {
  status: 0,
  code: "network_error",
  message: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.",
};

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  idempotencyKey?: string;
  csrfToken?: string;
  keepalive?: boolean;
};

function readFieldIssues(value: unknown): ApiFieldIssue[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const issues: ApiFieldIssue[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.field !== "string") continue;
    issues.push({
      field: record.field,
      code: typeof record.code === "string" ? record.code : "invalid",
      message:
        typeof record.message === "string"
          ? record.message
          : "Giá trị chưa hợp lệ.",
    });
  }
  return issues.length > 0 ? issues : undefined;
}

function failureFrom(response: Response, body: unknown): ApiFailure {
  const envelope =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).error
      : null;
  const error =
    envelope && typeof envelope === "object"
      ? (envelope as Record<string, unknown>)
      : null;

  const retryHeader = response.headers.get("retry-after");
  const retryAfter = retryHeader === null ? NaN : Number(retryHeader);

  return {
    status: response.status,
    code: typeof error?.code === "string" ? error.code : "http_error",
    message:
      typeof error?.message === "string"
        ? error.message
        : "Không xử lý được yêu cầu. Vui lòng thử lại sau.",
    fields: readFieldIssues(error?.fields),
    retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : undefined,
  };
}

async function send<T>(path: string, options: RequestOptions): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {};
  const init: RequestInit = {
    method: options.method ?? "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers,
  };

  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  if (options.idempotencyKey) {
    headers["idempotency-key"] = options.idempotencyKey;
  }
  if (options.csrfToken) {
    headers["x-csrf-token"] = options.csrfToken;
  }
  if (options.keepalive) init.keepalive = true;

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    return { ok: false, error: NETWORK_ERROR };
  }

  let body: unknown = null;
  try {
    const text = await response.text();
    body = text === "" ? null : JSON.parse(text);
  } catch {
    if (response.ok) {
      return {
        ok: false,
        error: {
          status: response.status,
          code: "invalid_response",
          message: "Máy chủ trả về dữ liệu không đọc được. Vui lòng thử lại.",
        },
      };
    }
  }

  if (response.ok) {
    return { ok: true, status: response.status, data: body as T };
  }
  return { ok: false, error: failureFrom(response, body) };
}

export function getJson<T>(path: string): Promise<ApiResult<T>> {
  return send<T>(path, { method: "GET" });
}

export function postJson<T>(
  path: string,
  body: unknown,
  options?: { idempotencyKey?: string; csrfToken?: string },
): Promise<ApiResult<T>> {
  return send<T>(path, { method: "POST", body, ...options });
}

export function patchJson<T>(
  path: string,
  body: unknown,
  options: { csrfToken?: string },
): Promise<ApiResult<T>> {
  return send<T>(path, { method: "PATCH", body, ...options });
}

export function deleteJson<T>(
  path: string,
  body: unknown,
  options: { csrfToken?: string },
): Promise<ApiResult<T>> {
  return send<T>(path, { method: "DELETE", body, ...options });
}

const CSRF_COOKIE_NAME = "__Host-inntech_csrf";
const CSRF_STORAGE_KEY = "inntech.admin.csrf";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(";")) {
    const entry = part.trim();
    const index = entry.indexOf("=");
    if (index <= 0) continue;
    if (entry.slice(0, index) !== name) continue;
    try {
      return decodeURIComponent(entry.slice(index + 1));
    } catch {
      return entry.slice(index + 1);
    }
  }
  return null;
}

/**
 * Double-submit token: cookie CSRF không HttpOnly do server W3A set lúc login.
 * GET /api/admin/session chỉ trả hash trong DB nên không thể trả token; đọc
 * cookie là cùng một giá trị server so sánh. sessionStorage là fallback.
 */
export function readCsrfToken(): string | null {
  const cookie = readCookie(CSRF_COOKIE_NAME);
  if (cookie) return cookie;
  try {
    return sessionStorage.getItem(CSRF_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberCsrfToken(token: string): void {
  try {
    sessionStorage.setItem(CSRF_STORAGE_KEY, token);
  } catch {
    /* sessionStorage bị chặn: cookie vẫn dùng được. */
  }
}

export function forgetCsrfToken(): void {
  try {
    sessionStorage.removeItem(CSRF_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
