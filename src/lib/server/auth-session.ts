/**
 * Admin session primitives (Wave 3A).
 * Cookie __Host-*, token 32 bytes, DB chỉ lưu SHA-256, CSRF double-submit.
 * Pure helpers tách khỏi DB để test bằng node:test.
 */

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import { serviceUnavailable } from "@/lib/server/api-errors";
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/lib/server/env";
import {
  insertRows,
  selectRows,
  updateRows,
} from "@/lib/server/supabase-rest";

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const IDLE_TTL_MS = 30 * 60 * 1000;
export const SESSION_MAX_AGE_SECONDS = SESSION_TTL_MS / 1000;

export type AdminSession = {
  id: string;
  admin_user_id: string;
  auth_epoch: number;
  membership_epoch: number;
  provider_updated_at: string | null;
  token_hash: string;
  csrf_hash: string;
  created_at: string;
  idle_expires_at: string;
  expires_at: string;
  revoked_at: string | null;
};

export function generateToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const rawValue = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }
  return cookies;
}

export function cookieValue(
  headers: { get(name: string): string | null },
  name: string,
): string | null {
  return parseCookieHeader(headers.get("cookie"))[name] ?? null;
}

type CookieOptions = {
  maxAge: number;
  httpOnly: boolean;
  sameSite: "Lax" | "Strict";
};

export function serializeCookie(
  name: string,
  value: string,
  options: CookieOptions,
): string {
  return [
    `${name}=${value}`,
    "Path=/",
    `Max-Age=${options.maxAge}`,
    "Secure",
    options.httpOnly ? "HttpOnly" : "",
    `SameSite=${options.sameSite}`,
  ]
    .filter(Boolean)
    .join("; ");
}

export function buildSessionCookies(
  token: string,
  csrfToken: string,
  maxAgeSeconds = SESSION_MAX_AGE_SECONDS,
): string[] {
  return [
    serializeCookie(SESSION_COOKIE_NAME, token, {
      maxAge: maxAgeSeconds,
      httpOnly: true,
      sameSite: "Lax",
    }),
    serializeCookie(CSRF_COOKIE_NAME, csrfToken, {
      maxAge: maxAgeSeconds,
      httpOnly: false,
      sameSite: "Strict",
    }),
  ];
}

export function clearSessionCookies(): string[] {
  return [
    serializeCookie(SESSION_COOKIE_NAME, "", {
      maxAge: 0,
      httpOnly: true,
      sameSite: "Lax",
    }),
    serializeCookie(CSRF_COOKIE_NAME, "", {
      maxAge: 0,
      httpOnly: false,
      sameSite: "Strict",
    }),
  ];
}

export function sessionWindows(now: Date): {
  idleExpiresAt: string;
  expiresAt: string;
} {
  return {
    idleExpiresAt: new Date(now.getTime() + IDLE_TTL_MS).toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  };
}

export function csrfMatches(
  session: Pick<AdminSession, "csrf_hash">,
  csrfCookieValue: string | null,
  csrfHeaderValue: string | null,
): boolean {
  if (!csrfCookieValue || !csrfHeaderValue) return false;
  if (!safeEqual(csrfCookieValue, csrfHeaderValue)) return false;
  return safeEqual(hashToken(csrfHeaderValue), session.csrf_hash);
}

export type AdminSessionSecrets = {
  session: AdminSession;
  token: string;
  csrfToken: string;
};

export async function createAdminSession(input: {
  adminUserId: string;
  authEpoch: number;
  membershipEpoch: number;
  providerUpdatedAt: string | null;
  now?: Date;
}): Promise<AdminSessionSecrets> {
  const now = input.now ?? new Date();
  const token = generateToken();
  const csrfToken = generateToken();
  const windows = sessionWindows(now);
  const id = randomUUID();

  const rows = await insertRows<AdminSession>("admin_sessions", {
    id,
    admin_user_id: input.adminUserId,
    auth_epoch: input.authEpoch,
    membership_epoch: input.membershipEpoch,
    provider_updated_at: input.providerUpdatedAt,
    token_hash: hashToken(token),
    csrf_hash: hashToken(csrfToken),
    created_at: now.toISOString(),
    idle_expires_at: windows.idleExpiresAt,
    expires_at: windows.expiresAt,
  });

  const session = rows[0];
  if (!session) throw serviceUnavailable();

  return { session, token, csrfToken };
}

export async function findSessionByToken(
  token: string,
  now: Date = new Date(),
): Promise<AdminSession | null> {
  const tokenHash = hashToken(token);
  const rows = await selectRows<AdminSession>(
    "admin_sessions",
    `token_hash=eq.${encodeURIComponent(tokenHash)}&revoked_at=is.null&select=*&limit=1`,
  );

  const session = rows[0];
  if (!session) return null;

  if (
    session.revoked_at !== null ||
    Date.parse(session.expires_at) <= now.getTime() ||
    Date.parse(session.idle_expires_at) <= now.getTime()
  ) {
    await updateRows("admin_sessions", `id=eq.${encodeURIComponent(session.id)}`, {
      revoked_at: now.toISOString(),
    }).catch(() => undefined);
    return null;
  }

  const nextIdle = Math.min(
    now.getTime() + IDLE_TTL_MS,
    Date.parse(session.expires_at),
  );
  const touched = await updateRows<AdminSession>(
    "admin_sessions",
    `id=eq.${encodeURIComponent(session.id)}&revoked_at=is.null`,
    { idle_expires_at: new Date(nextIdle).toISOString() },
  );

  return touched[0] ?? null;
}

export async function revokeSessionByToken(
  token: string,
  now: Date = new Date(),
): Promise<void> {
  await updateRows(
    "admin_sessions",
    `token_hash=eq.${encodeURIComponent(hashToken(token))}&revoked_at=is.null`,
    { revoked_at: now.toISOString() },
  );
}

export async function revokeAllSessions(
  adminUserId: string,
  now: Date = new Date(),
): Promise<void> {
  await updateRows(
    "admin_sessions",
    `admin_user_id=eq.${encodeURIComponent(adminUserId)}&revoked_at=is.null`,
    { revoked_at: now.toISOString() },
  );
}
