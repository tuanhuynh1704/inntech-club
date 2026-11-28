import type { NextRequest } from "next/server";

import { requireAdmin } from "@/lib/server/admin-auth";
import {
  ADMIN_COLLECTIONS,
  encodeCursor,
  parseListQuery,
} from "@/lib/server/admin-records";
import { jsonError, jsonNoStore } from "@/lib/server/api-response";
import { selectRows } from "@/lib/server/supabase-rest";

export async function GET(request: NextRequest): Promise<Response> {
  try {
    await requireAdmin(request);
    const { limit, offset, query } = parseListQuery(
      "applications",
      request.nextUrl.searchParams,
    );

    const items = await selectRows<Record<string, unknown>>(
      ADMIN_COLLECTIONS.applications.table,
      query,
    );
    const nextCursor =
      items.length === limit ? encodeCursor(offset + limit) : null;

    return jsonNoStore({ items, nextCursor });
  } catch (error) {
    return jsonError(error);
  }
}
