/**
 * Rate limit helpers (Wave 3A).
 * IP trusted chỉ khi TRUSTED_PROXY=vercel; ngược lại một bucket "unknown" toàn cục.
 * Không lưu plaintext: mọi key đi qua SHA-256 trước khi vào DB.
 */

import { createHash } from "node:crypto";

import { rateLimited } from "@/lib/server/api-errors";
import { rpc } from "@/lib/server/supabase-rest";

export const RATE_RULES = {
  frmIp: { scope: "frm:ip", limit: 60, windowSeconds: 600 },
  frmEmail: { scope: "frm:email", limit: 5, windowSeconds: 86_400 },
  recIp: { scope: "rec:ip", limit: 60, windowSeconds: 600 },
  recGlobal: { scope: "rec:global", limit: 300, windowSeconds: 600 },
  adminIp: { scope: "admin:ip", limit: 10, windowSeconds: 900 },
  adminEmail: { scope: "admin:email", limit: 5, windowSeconds: 900 },
} as const;

type HeaderGetter = { get(name: string): string | null };

function plausibleIp(value: string): boolean {
  if (value.length === 0 || value.length > 64) return false;
  return /^[0-9a-fA-F:.]+$/.test(value);
}

/** Trả IP thô (đã validate) hoặc "unknown". */
export function extractClientIp(
  headers: HeaderGetter,
  trustedProxy: "vercel" | null,
): string {
  if (trustedProxy !== "vercel") return "unknown";

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && plausibleIp(realIp)) return realIp;

  const forwarded = headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first && plausibleIp(first)) return first;

  return "unknown";
}

export function hashRateKey(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function ipRateKey(ip: string): string {
  return hashRateKey(`ip:${ip}`);
}

export function emailRateKey(email: string): string {
  return hashRateKey(`email:${email.trim().toLowerCase()}`);
}

/** Trả retry-after (giây) nếu bị giới hạn, null nếu được phép. */
export async function consumeRate(
  scope: string,
  keyHash: string,
  limit: number,
  windowSeconds: number,
): Promise<number | null> {
  const result = await rpc<number | null>("consume_rate_limit", {
    p_scope: scope,
    p_key_hash: keyHash,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  return typeof result === "number" ? result : null;
}

export async function enforceRate(
  rule: { scope: string; limit: number; windowSeconds: number },
  keyHash: string,
): Promise<void> {
  const retry = await consumeRate(rule.scope, keyHash, rule.limit, rule.windowSeconds);
  if (retry !== null) throw rateLimited(retry);
}
