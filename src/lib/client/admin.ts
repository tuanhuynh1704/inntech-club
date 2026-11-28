/**
 * Client admin transport + hằng trạng thái (Wave 3B).
 * Mirror contract W3A (`admin-records.ts`); không import `src/lib/server/*`.
 */

import {
  deleteJson,
  getJson,
  patchJson,
  postJson,
  readCsrfToken,
  rememberCsrfToken,
  type ApiResult,
} from "@/lib/client/api";

export type AdminSessionInfo = {
  admin: { id: string; email: string | null };
};

export type AdminRecord = Record<string, unknown>;

export type AdminList = {
  items: AdminRecord[];
  nextCursor: string | null;
};

export type CollectionName = "requests" | "applications";

export const REQUEST_STATUSES = [
  "new",
  "in_progress",
  "resolved",
  "spam",
] as const;
export const APPLICATION_STATUSES = [
  "new",
  "reviewing",
  "accepted",
  "rejected",
] as const;
export const REQUEST_KINDS = [
  "mentor",
  "marketplace",
  "business",
  "library",
] as const;

export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const STATUS_LABEL: Record<string, string> = {
  new: "Mới",
  in_progress: "Đang xử lý",
  resolved: "Đã xử lý",
  spam: "Spam",
  reviewing: "Đang xét",
  accepted: "Chấp nhận",
  rejected: "Từ chối",
};

const REQUEST_TRANSITIONS: Record<string, readonly string[]> = {
  new: ["in_progress", "resolved", "spam"],
  in_progress: ["resolved", "spam"],
  resolved: ["in_progress", "spam"],
  spam: [],
};

const APPLICATION_TRANSITIONS: Record<string, readonly string[]> = {
  new: ["reviewing", "accepted", "rejected"],
  reviewing: ["accepted", "rejected"],
  accepted: [],
  rejected: [],
};

export function statusesFor(collection: CollectionName): readonly string[] {
  return collection === "requests" ? REQUEST_STATUSES : APPLICATION_STATUSES;
}

/** Trạng thái được phép chuyển tới (luôn gồm trạng thái hiện tại). */
export function nextStatuses(
  collection: CollectionName,
  current: string,
): string[] {
  const table =
    collection === "requests" ? REQUEST_TRANSITIONS : APPLICATION_TRANSITIONS;
  return [current, ...(table[current] ?? [])];
}

export function formatDateTime(value: unknown): string {
  if (typeof value !== "string") return "—";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return value;
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return value;
  }
}

export function session(): Promise<ApiResult<AdminSessionInfo>> {
  return getJson<AdminSessionInfo>("/api/admin/session");
}

export function login(
  email: string,
  password: string,
): Promise<ApiResult<AdminSessionInfo & { csrfToken: string }>> {
  return postJson<AdminSessionInfo & { csrfToken: string }>(
    "/api/admin/session",
    { email, password },
  ).then((result) => {
    if (result.ok && typeof result.data.csrfToken === "string") {
      rememberCsrfToken(result.data.csrfToken);
    }
    return result;
  });
}

export function logout(): Promise<ApiResult<null>> {
  return deleteJson<null>("/api/admin/session", undefined, {
    csrfToken: readCsrfToken() ?? undefined,
  });
}

function listPath(
  collection: CollectionName,
  options: { status?: string; kind?: string; cursor?: string | null; limit?: number },
): string {
  const params = new URLSearchParams();
  params.set("limit", String(options.limit ?? 20));
  if (options.status) params.set("status", options.status);
  if (collection === "requests" && options.kind) params.set("kind", options.kind);
  if (options.cursor) params.set("cursor", options.cursor);
  return `/api/admin/${collection}?${params.toString()}`;
}

export function listRecords(
  collection: CollectionName,
  options: { status?: string; kind?: string; cursor?: string | null; limit?: number },
): Promise<ApiResult<AdminList>> {
  return getJson<AdminList>(listPath(collection, options));
}

export function patchStatus(
  collection: CollectionName,
  id: string,
  status: string,
  expectedVersion: number,
): Promise<ApiResult<{ item: AdminRecord }>> {
  return patchJson<{ item: AdminRecord }>(
    `/api/admin/${collection}/${encodeURIComponent(id)}`,
    { status, expectedVersion },
    { csrfToken: readCsrfToken() ?? undefined },
  );
}

export function deleteRecord(
  collection: CollectionName,
  id: string,
): Promise<ApiResult<null>> {
  return deleteJson<null>(
    `/api/admin/${collection}/${encodeURIComponent(id)}`,
    { confirm: "DELETE" },
    { csrfToken: readCsrfToken() ?? undefined },
  );
}

export function asString(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

export function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
