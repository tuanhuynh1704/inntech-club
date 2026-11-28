/**
 * Admin authentication (Wave 3A): mỗi request đọc lại provider + DB membership.
 * Fail-closed: provider lỗi → 503; user mất/banned/epoch lệch → revoke all + 401.
 * Không tin JWT metadata/role.
 */

import { ApiError, serviceUnavailable, unauthorized } from "@/lib/server/api-errors";
import {
  cookieValue,
  csrfMatches,
  createAdminSession,
  findSessionByToken,
  revokeAllSessions,
  revokeSessionByToken,
  type AdminSession,
  type AdminSessionSecrets,
} from "@/lib/server/auth-session";
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/lib/server/env";
import {
  adminGetUser,
  authPassword,
  selectRows,
  type ProviderUser,
} from "@/lib/server/supabase-rest";

export type AdminUserRow = {
  user_id: string;
  auth_epoch: number;
  membership_epoch: number;
  disabled_at: string | null;
  provider_updated_at: string | null;
};

export type AdminContext = {
  session: AdminSession;
  provider: ProviderUser;
  admin: AdminUserRow;
};

type HeaderGetter = { get(name: string): string | null };

export function sessionTokenFrom(headers: HeaderGetter): string | null {
  return cookieValue(headers, SESSION_COOKIE_NAME);
}

async function loadAdminUser(userId: string): Promise<AdminUserRow | null> {
  const rows = await selectRows<AdminUserRow>(
    "admin_users",
    `user_id=eq.${encodeURIComponent(userId)}&select=*&limit=1`,
  );
  return rows[0] ?? null;
}

async function revokeQuietly(userId: string): Promise<void> {
  try {
    await revokeAllSessions(userId);
  } catch {
    throw serviceUnavailable();
  }
}

function isBanned(provider: ProviderUser, now: Date): boolean {
  if (provider.deleted_at) return true;
  if (!provider.banned_until) return false;
  const until = Date.parse(provider.banned_until);
  return Number.isFinite(until) && until > now.getTime();
}

/**
 * Đọc session cookie → session DB → provider user → admin_users epoch.
 * Bất kỳ lệch nào cũng revoke toàn bộ session của user rồi trả 401.
 */
export async function requireAdmin(
  request: { headers: HeaderGetter },
): Promise<AdminContext> {
  const token = sessionTokenFrom(request.headers);
  if (!token) throw unauthorized();

  const now = new Date();
  const session = await findSessionByToken(token, now);
  if (!session) throw unauthorized();

  const provider = await adminGetUser(session.admin_user_id);
  if (!provider) {
    await revokeQuietly(session.admin_user_id);
    throw unauthorized();
  }

  if (isBanned(provider, now)) {
    await revokeQuietly(session.admin_user_id);
    throw unauthorized();
  }

  const admin = await loadAdminUser(session.admin_user_id);
  if (!admin || admin.disabled_at) {
    await revokeQuietly(session.admin_user_id);
    throw unauthorized();
  }

  if (
    session.auth_epoch !== admin.auth_epoch ||
    session.membership_epoch !== admin.membership_epoch
  ) {
    await revokeQuietly(session.admin_user_id);
    throw unauthorized();
  }

  if ((session.provider_updated_at ?? null) !== (provider.updated_at ?? null)) {
    await revokeQuietly(session.admin_user_id);
    throw unauthorized();
  }
  if (
    admin.provider_updated_at !== null &&
    session.provider_updated_at !== admin.provider_updated_at
  ) {
    await revokeQuietly(session.admin_user_id);
    throw unauthorized();
  }

  return { session, provider, admin };
}

export type AuthenticatedAdmin = {
  secrets: AdminSessionSecrets;
  admin: { id: string; email: string | null };
};

/** Login: sai email/password hoặc không phải admin đều trả cùng một lỗi. */
export async function authenticateAdmin(
  email: string,
  password: string,
): Promise<AuthenticatedAdmin> {
  const provider = await authPassword(email, password);
  if (!provider) throw unauthorized();
  if (isBanned(provider, new Date())) throw unauthorized();

  const admin = await loadAdminUser(provider.id);
  if (!admin || admin.disabled_at) throw unauthorized();

  const secrets = await createAdminSession({
    adminUserId: provider.id,
    authEpoch: admin.auth_epoch,
    membershipEpoch: admin.membership_epoch,
    providerUpdatedAt: provider.updated_at,
  });

  return {
    secrets,
    admin: { id: provider.id, email: provider.email },
  };
}

export function requireCsrf(
  request: { headers: HeaderGetter },
  session: Pick<AdminSession, "csrf_hash">,
): void {
  const cookie = cookieValue(request.headers, CSRF_COOKIE_NAME);
  const header = request.headers.get("x-csrf-token");
  if (!csrfMatches(session, cookie, header)) {
    throw new ApiError(403, "csrf_invalid", "CSRF token không hợp lệ.");
  }
}

export async function logout(request: { headers: HeaderGetter }): Promise<void> {
  const token = sessionTokenFrom(request.headers);
  if (!token) throw unauthorized();
  await revokeSessionByToken(token);
}
