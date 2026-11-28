/**
 * Idempotency helpers (Wave 3A): key format, SHA-256 scope+key, canonical body hash.
 * Pure phần hash; probe là lớp DB mỏng (service_role).
 */

import { createHash } from "node:crypto";

import { serviceUnavailable } from "@/lib/server/api-errors";
import { selectRows } from "@/lib/server/supabase-rest";

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function isValidIdempotencyKey(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;
  return IDEMPOTENCY_KEY_PATTERN.test(value);
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function hashIdempotencyKey(scope: string, key: string): string {
  return sha256(`${scope}\u0000${key}`);
}

/**
 * Canonical payload: chỉ field trong allowlist, sort key, trim string,
 * lowercase email, bỏ website/clientElapsedMs (không nằm trong allowlist).
 */
export function canonicalPayload(
  allowlist: readonly string[],
  payload: Record<string, unknown>,
): string {
  const keys = [...new Set(allowlist)].sort();
  const canonical: Record<string, string | boolean> = {};

  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
    const value = payload[key];
    if (typeof value === "string") {
      const trimmed = value.trim();
      canonical[key] = key === "email" ? trimmed.toLowerCase() : trimmed;
    } else if (typeof value === "boolean") {
      canonical[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      canonical[key] = String(value);
    } else if (value !== null && value !== undefined) {
      canonical[key] = JSON.stringify(value);
    }
  }

  return JSON.stringify(canonical);
}

export function hashRequestPayload(
  kind: string,
  allowlist: readonly string[],
  payload: Record<string, unknown>,
): string {
  return sha256(`${kind}\n${canonicalPayload(allowlist, payload)}`);
}

export type IdempotencyProbe =
  | { status: "replay"; response: unknown }
  | { status: "conflict" }
  | null;

type IdempotencyRow = {
  request_hash: string;
  response: unknown;
};

/** Chỉ đọc key còn hạn; key hết hạn coi như absent (submit_* sẽ dọn). */
export async function probeIdempotency(
  scope: string,
  keyHash: string,
  requestHash: string,
): Promise<IdempotencyProbe> {
  const now = new Date().toISOString();
  const query =
    `scope=eq.${encodeURIComponent(scope)}` +
    `&key_hash=eq.${encodeURIComponent(keyHash)}` +
    `&status=eq.completed` +
    `&expires_at=gt.${encodeURIComponent(now)}` +
    `&select=request_hash,response` +
    `&limit=1`;

  let rows: IdempotencyRow[];
  try {
    rows = await selectRows<IdempotencyRow>("idempotency_keys", query);
  } catch {
    throw serviceUnavailable();
  }

  const row = rows[0];
  if (!row) return null;
  if (row.request_hash !== requestHash) return { status: "conflict" };
  return { status: "replay", response: row.response };
}
