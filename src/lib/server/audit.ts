/**
 * Audit writer (Wave 3A): details đã sanitize, không PII, append-only ở DB.
 * Audit là best-effort sau mutation đã thành công (không làm fail response).
 */

import { insertRows } from "@/lib/server/supabase-rest";

const ALLOWED_DETAIL_KEYS = new Set([
  "status",
  "previousStatus",
  "reason",
  "kind",
  "fields",
  "count",
  "deleted",
  "dryRun",
]);

export function sanitizeDetails(
  input: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!input) return {};
  const output: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(input)) {
    if (!ALLOWED_DETAIL_KEYS.has(key)) continue;

    if (typeof value === "string") {
      output[key] = value.slice(0, 200);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      output[key] = value;
    } else if (typeof value === "boolean") {
      output[key] = value;
    } else if (Array.isArray(value)) {
      output[key] = value
        .filter((item): item is string => typeof item === "string")
        .slice(0, 20)
        .map((item) => item.slice(0, 80));
    }
  }

  return output;
}

export type AuditInput = {
  actorUserId: string | null;
  action: string;
  requestId?: string | null;
  applicationId?: string | null;
  details?: Record<string, unknown>;
};

export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await insertRows("audit_events", {
      actor_user_id: input.actorUserId,
      action: input.action.slice(0, 80),
      request_id: input.requestId ?? null,
      application_id: input.applicationId ?? null,
      details: sanitizeDetails(input.details),
    });
  } catch {
    /* Không log PII; mutation đã thành công nên audit lỗi không đổi status. */
  }
}
