import type { NextRequest } from "next/server";

import {
  assertAllowedFields,
  assertContentLength,
  assertJsonContentType,
  readJsonBody,
} from "@/lib/server/api-body";
import {
  ApiError,
  invalidRequest,
  methodNotAllowed,
  rateLimited,
  serviceUnavailable,
  unconfigured,
  validationFailed,
} from "@/lib/server/api-errors";
import { assertPostOrigin } from "@/lib/server/api-origin";
import { jsonError, jsonNoStore } from "@/lib/server/api-response";
import {
  getAdminNotifyTo,
  getOriginPolicy,
  getResendConfig,
  getSupabaseConfig,
  getTrustedProxy,
} from "@/lib/server/env";
import {
  hashIdempotencyKey,
  hashRequestPayload,
  isValidIdempotencyKey,
  probeIdempotency,
} from "@/lib/server/idempotency";
import {
  emailRateKey,
  extractClientIp,
  ipRateKey,
} from "@/lib/server/rate-limit";
import { assertRetentionHealthy } from "@/lib/server/retention";
import { rpc } from "@/lib/server/supabase-rest";
import {
  CONSENT_FIELD,
  FORM_FIELDS,
  REQUEST_EXTRA_FIELDS,
  isConsentGiven,
  isFormKind,
  validateRequestPayload,
} from "@/lib/server/validation";

type SubmitResult = {
  outcome?: unknown;
  response?: unknown;
  retryAfter?: unknown;
};

function requestResponse(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const response = value as Record<string, unknown>;
  if (typeof response.id !== "string") return null;
  if (typeof response.reference !== "string") return null;
  if (typeof response.receivedAt !== "string") return null;
  return response;
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    assertJsonContentType(request.headers);
    assertPostOrigin(request.headers, getOriginPolicy());

    const idempotencyKey = request.headers.get("idempotency-key");
    if (!isValidIdempotencyKey(idempotencyKey)) {
      throw new ApiError(
        400,
        "idempotency_key_invalid",
        "Idempotency-Key phải dài 16–128 ký tự [A-Za-z0-9_-].",
      );
    }

    assertContentLength(request.headers);
    const body = await readJsonBody(request);

    const kind = body.kind;
    if (!isFormKind(kind)) {
      throw invalidRequest("kind không hợp lệ.");
    }
    if (!isConsentGiven(body)) {
      throw invalidRequest("Cần đồng ý trước khi gửi.");
    }
    assertAllowedFields(body, [
      "kind",
      CONSENT_FIELD,
      ...REQUEST_EXTRA_FIELDS,
      ...FORM_FIELDS[kind],
    ]);

    const validation = validateRequestPayload(kind, body);
    if (!validation.ok) throw validationFailed(validation.issues);

    if (!getSupabaseConfig()) throw unconfigured();

    const scope = `frm:${kind}`;
    const keyHash = hashIdempotencyKey(scope, idempotencyKey as string);
    const requestHash = hashRequestPayload(
      kind,
      [...FORM_FIELDS[kind], CONSENT_FIELD],
      body,
    );

    const probe = await probeIdempotency(scope, keyHash, requestHash);
    if (probe?.status === "replay") {
      return jsonNoStore(probe.response, 200);
    }
    if (probe?.status === "conflict") {
      throw new ApiError(
        409,
        "idempotency_conflict",
        "Idempotency-Key đã dùng cho nội dung khác.",
      );
    }

    if (!getResendConfig() || !getAdminNotifyTo()) throw unconfigured();
    await assertRetentionHealthy();

    const ip = extractClientIp(request.headers, getTrustedProxy());
    const result = await rpc<SubmitResult>("submit_request", {
      p_kind: kind,
      p_form: kind,
      p_fields: validation.value.fields,
      p_email: validation.value.email,
      p_email_hash: emailRateKey(validation.value.emailNormalized),
      p_ip_hash: ipRateKey(ip),
      p_spam: validation.value.spam,
      p_consent_at: new Date().toISOString(),
      p_idem_scope: scope,
      p_idem_key_hash: keyHash,
      p_request_hash: requestHash,
      p_admin_to: getAdminNotifyTo() ?? "",
      p_idem_ttl_seconds: 86_400,
    });

    if (result?.outcome === "created" || result?.outcome === "replay") {
      const response = requestResponse(result.response);
      if (!response) throw serviceUnavailable();
      return jsonNoStore(response, result.outcome === "created" ? 201 : 200);
    }
    if (result?.outcome === "conflict") {
      throw new ApiError(
        409,
        "idempotency_conflict",
        "Idempotency-Key đã dùng cho nội dung khác.",
      );
    }
    if (result?.outcome === "rate_limited") {
      throw rateLimited(
        typeof result.retryAfter === "number" ? result.retryAfter : 60,
      );
    }

    throw serviceUnavailable();
  } catch (error) {
    return jsonError(error);
  }
}

export function GET(): Response {
  return jsonError(methodNotAllowed("POST"));
}
