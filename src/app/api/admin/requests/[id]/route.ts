import type { NextRequest } from "next/server";

import { requireAdmin, requireCsrf } from "@/lib/server/admin-auth";
import {
  canTransition,
  isCollectionStatus,
  isUuid,
} from "@/lib/server/admin-records";
import {
  assertAllowedFields,
  assertContentLength,
  assertJsonContentType,
  readJsonBody,
} from "@/lib/server/api-body";
import {
  ApiError,
  invalidRequest,
  notFound,
  validationFailed,
} from "@/lib/server/api-errors";
import { assertPostOrigin } from "@/lib/server/api-origin";
import { emptyNoStore, jsonError, jsonNoStore } from "@/lib/server/api-response";
import { recordAudit } from "@/lib/server/audit";
import { getOriginPolicy } from "@/lib/server/env";
import { deleteRows, selectRows, updateRows } from "@/lib/server/supabase-rest";

type RouteContext = { params: Promise<{ id: string }> };

async function loadRequest(id: string): Promise<Record<string, unknown> | null> {
  const rows = await selectRows<Record<string, unknown>>(
    "requests",
    `id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
  );
  return rows[0] ?? null;
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    if (!isUuid(id)) throw notFound();

    const item = await loadRequest(id);
    if (!item) throw notFound();
    return jsonNoStore({ item });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  try {
    assertJsonContentType(request.headers);
    assertPostOrigin(request.headers, getOriginPolicy());

    const admin = await requireAdmin(request);
    requireCsrf(request, admin.session);

    assertContentLength(request.headers);
    const body = await readJsonBody(request);
    assertAllowedFields(body, ["status", "expectedVersion"]);

    const status = typeof body.status === "string" ? body.status : null;
    const expectedVersion = body.expectedVersion;
    if (
      !status ||
      !isCollectionStatus("requests", status) ||
      typeof expectedVersion !== "number" ||
      !Number.isInteger(expectedVersion) ||
      expectedVersion < 0
    ) {
      throw validationFailed([
        {
          field: !status || !isCollectionStatus("requests", status) ? "status" : "expectedVersion",
          code: "invalid_value",
          message: "Giá trị không hợp lệ.",
        },
      ]);
    }

    const { id } = await context.params;
    if (!isUuid(id)) throw notFound();

    const current = await loadRequest(id);
    if (!current) throw notFound();

    const previousStatus = typeof current.status === "string" ? current.status : "";
    if (!canTransition("requests", previousStatus, status)) {
      throw new ApiError(
        422,
        "invalid_transition",
        `Không thể chuyển trạng thái từ ${previousStatus} sang ${status}.`,
      );
    }

    const updated = await updateRows<Record<string, unknown>>(
      "requests",
      `id=eq.${encodeURIComponent(id)}&version=eq.${expectedVersion}`,
      { status },
    );

    if (updated.length === 0) {
      const existing = await loadRequest(id);
      if (!existing) throw notFound();
      throw new ApiError(409, "stale_version", "Dữ liệu đã thay đổi, tải lại và thử lại.");
    }

    await recordAudit({
      actorUserId: admin.provider.id,
      action: "request.status_changed",
      requestId: id,
      details: { status, previousStatus },
    });

    return jsonNoStore({ item: updated[0] });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  try {
    assertJsonContentType(request.headers);
    assertPostOrigin(request.headers, getOriginPolicy());

    const admin = await requireAdmin(request);
    requireCsrf(request, admin.session);

    assertContentLength(request.headers);
    const body = await readJsonBody(request);
    assertAllowedFields(body, ["confirm"]);
    if (body.confirm !== "DELETE") {
      throw invalidRequest('Cần {"confirm":"DELETE"}.');
    }

    const { id } = await context.params;
    if (!isUuid(id)) throw notFound();

    const existing = await loadRequest(id);
    if (!existing) throw notFound();

    await recordAudit({
      actorUserId: admin.provider.id,
      action: "request.deleted",
      requestId: id,
      details: {
        deleted: true,
        kind: typeof existing.kind === "string" ? existing.kind : "unknown",
      },
    });
    await deleteRows("requests", `id=eq.${encodeURIComponent(id)}`);

    return emptyNoStore(204);
  } catch (error) {
    return jsonError(error);
  }
}
