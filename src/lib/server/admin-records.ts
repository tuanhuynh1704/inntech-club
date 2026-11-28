/**
 * Shared admin list/detail rules for requests & applications (Wave 3A).
 * Pure: cursor opaque, filter parsing, status transitions, UUID check.
 */

import { ApiError, invalidRequest } from "@/lib/server/api-errors";

export type CollectionName = "requests" | "applications";

export const REQUEST_STATUSES = ["new", "in_progress", "resolved", "spam"] as const;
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

export const ADMIN_COLLECTIONS = {
  requests: {
    table: "requests",
    statuses: REQUEST_STATUSES,
    supportsKind: true,
  },
  applications: {
    table: "applications",
    statuses: APPLICATION_STATUSES,
    supportsKind: false,
  },
} as const;

const REQUEST_TRANSITIONS: Record<RequestStatus, readonly RequestStatus[]> = {
  new: ["in_progress", "resolved", "spam"],
  in_progress: ["resolved", "spam"],
  resolved: ["in_progress", "spam"],
  spam: [],
};

const APPLICATION_TRANSITIONS: Record<
  ApplicationStatus,
  readonly ApplicationStatus[]
> = {
  new: ["reviewing", "accepted", "rejected"],
  reviewing: ["accepted", "rejected"],
  accepted: [],
  rejected: [],
};

export function isCollectionStatus(
  collection: CollectionName,
  value: string,
): boolean {
  return (ADMIN_COLLECTIONS[collection].statuses as readonly string[]).includes(value);
}

export function canTransition(
  collection: CollectionName,
  from: string,
  to: string,
): boolean {
  if (from === to) return true;
  if (collection === "requests") {
    const allowed = REQUEST_TRANSITIONS[from as RequestStatus];
    return Boolean(allowed?.includes(to as RequestStatus));
  }
  const allowed = APPLICATION_TRANSITIONS[from as ApplicationStatus];
  return Boolean(allowed?.includes(to as ApplicationStatus));
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

const CURSOR_MAX_LENGTH = 512;

export function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ o: offset }), "utf8").toString("base64url");
}

export function decodeCursor(cursor: string): number {
  if (cursor.length === 0 || cursor.length > CURSOR_MAX_LENGTH) {
    throw invalidRequest("Cursor không hợp lệ.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw invalidRequest("Cursor không hợp lệ.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw invalidRequest("Cursor không hợp lệ.");
  }
  const offset = (parsed as { o?: unknown }).o;
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0) {
    throw invalidRequest("Cursor không hợp lệ.");
  }
  return offset;
}

export type ListQuery = {
  limit: number;
  offset: number;
  query: string;
};

function isIsoDate(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

export function parseListQuery(
  collection: CollectionName,
  searchParams: URLSearchParams,
): ListQuery {
  const rawLimit = searchParams.get("limit");
  let limit = 20;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
      throw new ApiError(400, "invalid_request", "limit phải từ 1 đến 50.");
    }
    limit = parsed;
  }

  const rawCursor = searchParams.get("cursor");
  const offset = rawCursor === null ? 0 : decodeCursor(rawCursor);

  const filters: string[] = [
    "select=*",
    "order=created_at.desc",
    `limit=${limit}`,
    `offset=${offset}`,
  ];

  const status = searchParams.get("status");
  if (status !== null) {
    if (!isCollectionStatus(collection, status)) {
      throw new ApiError(400, "invalid_request", "status không hợp lệ.");
    }
    filters.push(`status=eq.${encodeURIComponent(status)}`);
  }

  if (collection === "requests") {
    const kind = searchParams.get("kind");
    if (kind !== null) {
      if (!(REQUEST_KINDS as readonly string[]).includes(kind)) {
        throw new ApiError(400, "invalid_request", "kind không hợp lệ.");
      }
      filters.push(`kind=eq.${encodeURIComponent(kind)}`);
    }
  }

  const from = searchParams.get("from");
  if (from !== null) {
    if (!isIsoDate(from)) {
      throw new ApiError(400, "invalid_request", "from phải là ISO date.");
    }
    filters.push(`created_at=gte.${encodeURIComponent(from)}`);
  }

  const to = searchParams.get("to");
  if (to !== null) {
    if (!isIsoDate(to)) {
      throw new ApiError(400, "invalid_request", "to phải là ISO date.");
    }
    filters.push(`created_at=lte.${encodeURIComponent(to)}`);
  }

  return { limit, offset, query: filters.join("&") };
}
