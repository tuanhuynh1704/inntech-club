/**
 * JSON body guard (Wave 3A): content-type, Content-Length sớm, stream cap 32KB,
 * JSON hợp lệ là object, unknown field → 400.
 */

import { ApiError, invalidRequest } from "@/lib/server/api-errors";

export const MAX_BODY_BYTES = 32 * 1024;

export type JsonObject = Record<string, unknown>;

export function assertJsonContentType(headers: Headers): void {
  const raw = headers.get("content-type");
  if (!raw) {
    throw new ApiError(415, "unsupported_media_type", "Content-Type phải là application/json.");
  }
  const mime = raw.split(";")[0]?.trim().toLowerCase();
  if (mime !== "application/json") {
    throw new ApiError(415, "unsupported_media_type", "Content-Type phải là application/json.");
  }
}

export function assertContentLength(headers: Headers): void {
  const raw = headers.get("content-length");
  if (!raw) return;
  const value = Number.parseInt(raw, 10);
  if (Number.isFinite(value) && value > MAX_BODY_BYTES) {
    throw new ApiError(413, "payload_too_large", "Dữ liệu vượt quá 32KB.");
  }
}

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ApiError(400, "invalid_request", "Body không phải UTF-8 hợp lệ.");
  }
}

export async function readJsonBody(request: Request): Promise<JsonObject> {
  assertContentLength(request.headers);

  const raw = request.body;
  let text = "";

  if (raw) {
    const reader = raw.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > MAX_BODY_BYTES) {
          await reader.cancel().catch(() => undefined);
          throw new ApiError(413, "payload_too_large", "Dữ liệu vượt quá 32KB.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    text = decodeUtf8(merged);
  }

  if (text.trim() === "") {
    throw invalidRequest("Body JSON rỗng.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw invalidRequest("JSON không hợp lệ.");
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw invalidRequest("Body phải là JSON object.");
  }

  return parsed as JsonObject;
}

export function assertAllowedFields(body: JsonObject, allowed: readonly string[]): void {
  const allow = new Set(allowed);
  for (const key of Object.keys(body)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      throw invalidRequest(`Trường không được phép: ${key}`);
    }
    if (!allow.has(key)) {
      throw invalidRequest(`Trường không được phép: ${key}`);
    }
  }
}
