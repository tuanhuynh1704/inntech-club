/**
 * Route handler response helpers (Wave 3A): no-store, envelope lỗi thống nhất.
 */

import { NextResponse } from "next/server";

import { toErrorResponse } from "@/lib/server/api-errors";

export function jsonError(error: unknown): NextResponse {
  const { status, body, headers } = toErrorResponse(error);
  return NextResponse.json(body, {
    status,
    headers: { ...headers, "cache-control": "no-store" },
  });
}

export function jsonNoStore(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { ...(headers ?? {}), "cache-control": "no-store" },
  });
}

export function emptyNoStore(status = 204): NextResponse {
  return new NextResponse(null, {
    status,
    headers: { "cache-control": "no-store" },
  });
}
