import { isValidSavedKey } from "./identity";

export const SAVED_STORAGE_KEY = "inntech.saved.v1";
export const SAVED_MAX_ITEMS = 100;
export const SAVED_MAX_BYTES = 64 * 1024;
const MAX_FUTURE_MS = 5 * 60 * 1000;
const MAX_PARSE_BYTES = 1024 * 1024;

export type SavedItem = { k: string; t: number };

export type SavedSnapshotStatus = "ok" | "corrupt" | "unavailable";
export type SavedStatus = SavedSnapshotStatus | "error" | "limit_reached";

export type SavedSnapshot = {
  items: SavedItem[];
  status: SavedSnapshotStatus;
};

export type SaveResult = { ok: boolean; status: SavedStatus };

const EMPTY: SavedSnapshot = { items: [], status: "ok" };

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Parse raw JSON thành snapshot. Luôn an toàn với dữ liệu hỏng:
 * giữ các item hợp lệ, dedupe (mới nhất thắng), tối đa 100 item.
 */
export function parseSavedRaw(
  raw: string | null,
  now: number = Date.now(),
): SavedSnapshot {
  if (raw === null || raw.trim() === "") return EMPTY;
  if (byteLength(raw) > MAX_PARSE_BYTES) {
    return { items: [], status: "corrupt" };
  }
  /* Raw quá lớn: không salvage — coi toàn bộ là hỏng để buộc reset. */
  if (byteLength(raw) > SAVED_MAX_BYTES) {
    return { items: [], status: "corrupt" };
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { items: [], status: "corrupt" };
  }

  if (typeof data !== "object" || data === null) {
    return { items: [], status: "corrupt" };
  }

  const record = data as { v?: unknown; items?: unknown };
  if (record.v !== 1 || !Array.isArray(record.items)) {
    return { items: [], status: "corrupt" };
  }

  const latest = new Map<string, number>();
  for (const candidate of record.items) {
    if (typeof candidate !== "object" || candidate === null) continue;
    const item = candidate as { k?: unknown; t?: unknown };
    if (typeof item.k !== "string" || typeof item.t !== "number") continue;
    if (!Number.isFinite(item.t) || item.t <= 0) continue;
    if (item.t > now + MAX_FUTURE_MS) continue;
    if (!isValidSavedKey(item.k)) continue;
    const previous = latest.get(item.k);
    if (previous === undefined || item.t > previous) latest.set(item.k, item.t);
  }

  const items = Array.from(latest, ([k, t]) => ({ k, t }))
    .sort((a, b) => b.t - a.t)
    .slice(0, SAVED_MAX_ITEMS);

  return { items, status: "ok" };
}

export function serializeSaved(items: SavedItem[]): string {
  return JSON.stringify({
    v: 1,
    items: items
      .slice(0, SAVED_MAX_ITEMS)
      .map((item) => ({ k: item.k, t: item.t })),
  });
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readRaw(): { raw: string | null; unavailable: boolean } {
  const storage = getStorage();
  if (!storage) return { raw: null, unavailable: typeof window !== "undefined" };
  try {
    return { raw: storage.getItem(SAVED_STORAGE_KEY), unavailable: false };
  } catch {
    return { raw: null, unavailable: true };
  }
}

let cache: SavedSnapshot | null = null;
let cacheRaw: string | null | undefined;
const listeners = new Set<() => void>();
let listening = false;

function readSnapshot(): SavedSnapshot {
  const { raw, unavailable } = readRaw();
  if (cache && cacheRaw === raw) return cache;
  cacheRaw = raw;
  if (unavailable) {
    cache = { items: [], status: "unavailable" };
  } else {
    cache = parseSavedRaw(raw);
  }
  return cache;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function ensureStorageListener(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== null && event.key !== SAVED_STORAGE_KEY) return;
    cache = null;
    cacheRaw = undefined;
    emit();
  });
}

export function subscribeSaved(listener: () => void): () => void {
  ensureStorageListener();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSavedSnapshot(): SavedSnapshot {
  return readSnapshot();
}

/** Server snapshot cố định để tránh hydration mismatch. */
export const SAVED_SERVER_SNAPSHOT: SavedSnapshot = EMPTY;

export function getSavedServerSnapshot(): SavedSnapshot {
  return SAVED_SERVER_SNAPSHOT;
}

function write(items: SavedItem[]): SaveResult {
  const storage = getStorage();
  if (!storage) return { ok: false, status: "unavailable" };
  const raw = serializeSaved(items);
  try {
    storage.setItem(SAVED_STORAGE_KEY, raw);
    cache = null;
    cacheRaw = undefined;
    emit();
    return { ok: true, status: "ok" };
  } catch {
    return { ok: false, status: "error" };
  }
}

export function saveItem(key: string): SaveResult {
  if (!isValidSavedKey(key)) return { ok: false, status: "error" };
  const snapshot = readSnapshot();
  if (snapshot.status === "corrupt") return { ok: false, status: "corrupt" };
  if (snapshot.status === "unavailable") {
    return { ok: false, status: "unavailable" };
  }

  const existing = snapshot.items.find((item) => item.k === key);
  if (existing) {
    const items = snapshot.items.map((item) =>
      item.k === key ? { ...item, t: Date.now() } : item,
    );
    return write(items);
  }
  if (snapshot.items.length >= SAVED_MAX_ITEMS) {
    return { ok: false, status: "limit_reached" };
  }
  return write([{ k: key, t: Date.now() }, ...snapshot.items]);
}

export function removeSavedItem(key: string): SaveResult {
  const snapshot = readSnapshot();
  if (snapshot.status === "corrupt") return { ok: false, status: "corrupt" };
  if (snapshot.status === "unavailable") {
    return { ok: false, status: "unavailable" };
  }
  return write(snapshot.items.filter((item) => item.k !== key));
}

/** Xoá raw và mọi trạng thái hỏng — chỉ gọi từ hành động "Đặt lại" rõ ràng. */
export function resetSaved(): SaveResult {
  const storage = getStorage();
  if (!storage) return { ok: false, status: "unavailable" };
  try {
    storage.removeItem(SAVED_STORAGE_KEY);
    cache = null;
    cacheRaw = undefined;
    emit();
    return { ok: true, status: "ok" };
  } catch {
    return { ok: false, status: "error" };
  }
}
