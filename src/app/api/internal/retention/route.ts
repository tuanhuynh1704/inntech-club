import type { NextRequest } from "next/server";

import { methodNotAllowed, unauthorized, unconfigured } from "@/lib/server/api-errors";
import { jsonError, jsonNoStore } from "@/lib/server/api-response";
import { safeEqual } from "@/lib/server/auth-session";
import { getCronSecret, getSupabaseConfig } from "@/lib/server/env";
import { requestRetention } from "@/lib/server/retention";

function requireCron(request: NextRequest): void {
  const header = request.headers.get("authorization");
  if (!header || !header.startsWith("Bearer ")) throw unauthorized();

  const secret = getCronSecret();
  if (!secret) throw unconfigured();

  if (!safeEqual(header, `Bearer ${secret}`)) throw unauthorized();
}

export async function GET(request: NextRequest): Promise<Response> {
  try {
    requireCron(request);
    if (!getSupabaseConfig()) throw unconfigured();

    const dryRun = request.nextUrl.searchParams.get("dryRun") === "1";
    const counts = await requestRetention(dryRun);
    return jsonNoStore({ dryRun, counts });
  } catch (error) {
    return jsonError(error);
  }
}

export function POST(): Response {
  return jsonError(methodNotAllowed("GET"));
}
