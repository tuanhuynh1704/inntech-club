/**
 * Canonical saved key = `kind:id`. Không lưu title/href vào localStorage.
 */

export const SAVED_KINDS = [
  "ai-tool",
  "study-tool",
  "cv-template",
  "template",
  "prompt",
  "document",
  "slide",
  "video",
  "skill",
  "path",
  "event",
  "competition",
  "hackathon",
  "scholarship",
  "job",
  "project",
  "mentor",
  "product",
  "challenge",
  "service",
  "case",
  "drive",
] as const;

export type SavedKind = (typeof SAVED_KINDS)[number];

const KIND_SET = new Set<string>(SAVED_KINDS);
const ID_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
/* Drive ID: 1–200 ký tự, case-sensitive, chỉ [A-Za-z0-9_-]. */
const DRIVE_ID_RE = /^[A-Za-z0-9_-]+$/;
/** Addendum C1: `kind:id` tối đa 208 ký tự (không đổi shape lưu). */
const MAX_SAVED_KEY_LENGTH = 208;
const MAX_DRIVE_ID_LENGTH = 200;

export function isSavedKind(value: string): value is SavedKind {
  return KIND_SET.has(value);
}

export function splitSavedKey(
  key: string,
): { kind: SavedKind; id: string } | null {
  if (!key || key.length > MAX_SAVED_KEY_LENGTH) return null;
  const separator = key.indexOf(":");
  if (separator <= 0 || separator === key.length - 1) return null;
  const kind = key.slice(0, separator);
  const id = key.slice(separator + 1);
  if (!isSavedKind(kind)) return null;
  return { kind, id };
}

export function isValidSavedKey(key: string): boolean {
  const parts = splitSavedKey(key);
  if (!parts) return false;
  if (parts.kind === "drive") {
    return (
      parts.id.length <= MAX_DRIVE_ID_LENGTH && DRIVE_ID_RE.test(parts.id)
    );
  }
  return ID_RE.test(parts.id);
}

/** Tạo key canonical; trả null nếu id không hợp lệ (không lưu rác). */
export function makeSavedKey(kind: SavedKind, id: string): string | null {
  const key = `${kind}:${id}`;
  return isValidSavedKey(key) ? key : null;
}

export function isDriveSavedKey(key: string): boolean {
  return splitSavedKey(key)?.kind === "drive";
}
