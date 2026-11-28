/**
 * Supabase REST client tối giản (Wave 3A).
 * - rpc / auth password (anon) / admin user (service role) / table helpers.
 * - Timeout ~5s, typed ApiError 503 fail-closed.
 * - Không log token, key, email hay response body.
 */

import { serviceUnavailable, unconfigured } from "@/lib/server/api-errors";
import { getSupabaseConfig } from "@/lib/server/env";

const TIMEOUT_MS = 5_000;

type FetchOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  key: "anon" | "service";
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
};

async function restFetch(path: string, options: FetchOptions): Promise<Response> {
  const config = getSupabaseConfig();
  if (!config) throw unconfigured();

  const key = options.key === "anon" ? config.anonKey : config.serviceRoleKey;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TIMEOUT_MS);

  try {
    return await fetch(`${config.url}${path}`, {
      method: options.method ?? "GET",
      headers: {
        apikey: key,
        authorization: `Bearer ${key}`,
        accept: "application/json",
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...(options.extraHeaders ?? {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch {
    throw serviceUnavailable();
  } finally {
    clearTimeout(timer);
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.trim() === "") return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw serviceUnavailable();
  }
}

export async function rpc<T>(
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await restFetch(`/rest/v1/rpc/${encodeURIComponent(name)}`, {
    method: "POST",
    body,
    key: "service",
  });
  if (!response.ok) throw serviceUnavailable();
  return (await readJson(response)) as T;
}

export type AuthUser = {
  id: string;
  email: string | null;
  updated_at: string | null;
  banned_until: string | null;
  deleted_at: string | null;
};

type RawAuthResponse = {
  user?: {
    id?: unknown;
    email?: unknown;
    updated_at?: unknown;
    banned_until?: unknown;
    deleted_at?: unknown;
  };
};

/** Đăng nhập email/password bằng anon key; sai thông tin → null (401 generic). */
export async function authPassword(
  email: string,
  password: string,
): Promise<AuthUser | null> {
  const response = await restFetch("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password },
    key: "anon",
  });

  if (response.status === 400 || response.status === 401 || response.status === 403) {
    return null;
  }
  if (!response.ok) throw serviceUnavailable();

  const payload = (await readJson(response)) as RawAuthResponse | null;
  const user = payload?.user;
  if (!user || typeof user.id !== "string") {
    throw serviceUnavailable();
  }

  return {
    id: user.id,
    email: typeof user.email === "string" ? user.email : null,
    updated_at: typeof user.updated_at === "string" ? user.updated_at : null,
    banned_until:
      typeof user.banned_until === "string" ? user.banned_until : null,
    deleted_at: typeof user.deleted_at === "string" ? user.deleted_at : null,
  };
}

export type ProviderUser = {
  id: string;
  email: string | null;
  updated_at: string | null;
  banned_until: string | null;
  deleted_at: string | null;
};

/** Service-role read: user mất → null; lỗi provider → 503 fail-closed. */
export async function adminGetUser(id: string): Promise<ProviderUser | null> {
  const response = await restFetch(
    `/auth/v1/admin/users/${encodeURIComponent(id)}`,
    { key: "service" },
  );

  if (response.status === 404) return null;
  if (!response.ok) throw serviceUnavailable();

  const payload = (await readJson(response)) as Record<string, unknown> | null;
  if (!payload || typeof payload.id !== "string") {
    throw serviceUnavailable();
  }

  return {
    id: payload.id,
    email: typeof payload.email === "string" ? payload.email : null,
    updated_at: typeof payload.updated_at === "string" ? payload.updated_at : null,
    banned_until: typeof payload.banned_until === "string" ? payload.banned_until : null,
    deleted_at: typeof payload.deleted_at === "string" ? payload.deleted_at : null,
  };
}

export async function selectRows<T>(
  table: string,
  query: string,
): Promise<T[]> {
  const response = await restFetch(`/rest/v1/${table}?${query}`, {
    key: "service",
  });
  if (!response.ok) throw serviceUnavailable();
  const payload = await readJson(response);
  if (!Array.isArray(payload)) throw serviceUnavailable();
  return payload as T[];
}

export async function insertRows<T>(
  table: string,
  rows: unknown,
  options?: { ignoreDuplicates?: boolean },
): Promise<T[]> {
  const prefer = [
    "return=representation",
    options?.ignoreDuplicates ? "resolution=ignore-duplicates" : "",
  ]
    .filter(Boolean)
    .join(",");

  const response = await restFetch(`/rest/v1/${table}`, {
    method: "POST",
    body: rows,
    key: "service",
    extraHeaders: { prefer },
  });
  if (!response.ok) throw serviceUnavailable();
  const payload = await readJson(response);
  if (!Array.isArray(payload)) throw serviceUnavailable();
  return payload as T[];
}

export async function updateRows<T>(
  table: string,
  query: string,
  patch: Record<string, unknown>,
): Promise<T[]> {
  const response = await restFetch(`/rest/v1/${table}?${query}`, {
    method: "PATCH",
    body: patch,
    key: "service",
    extraHeaders: { prefer: "return=representation" },
  });
  if (!response.ok) throw serviceUnavailable();
  const payload = await readJson(response);
  if (!Array.isArray(payload)) throw serviceUnavailable();
  return payload as T[];
}

export async function deleteRows(table: string, query: string): Promise<void> {
  const response = await restFetch(`/rest/v1/${table}?${query}`, {
    method: "DELETE",
    key: "service",
  });
  if (!response.ok) throw serviceUnavailable();
}
