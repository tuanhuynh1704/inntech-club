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
import { getCampaignState } from "@/lib/server/campaigns";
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
  APPLICATION_FIELDS,
  CONSENT_FIELD,
  isConsentGiven,
  validateApplicationPayload,
} from "@/lib/server/validation";

type SubmitResult = {
  outcome?: unknown;
  response?: unknown;
  retryAfter?: unknown;
};

function receiptResponse(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object") return null;
  const response = value as Record<string, unknown>;
  if (typeof response.reference !== "string") return null;
  if (typeof response.receivedAt !== "string") return null;
  /* Không trả application id hay reference cũ. */
  return { reference: response.reference, receivedAt: response.receivedAt };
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

    if (!isConsentGiven(body)) {
      throw invalidRequest("Cần đồng ý trước khi gửi.");
    }
    assertAllowedFields(body, [CONSENT_FIELD, ...APPLICATION_FIELDS]);

    const validation = validateApplicationPayload(body);
    if (!validation.ok) throw validationFailed(validation.issues);

    if (!getSupabaseConfig()) throw unconfigured();

    const scope = "rec";
    const keyHash = hashIdempotencyKey(scope, idempotencyKey as string);
    const requestHash = hashRequestPayload(
      "application",
      [...APPLICATION_FIELDS, CONSENT_FIELD],
      body,
    );

    const probe = await probeIdempotency(scope, keyHash, requestHash);
    if (probe?.status === "replay") {
      const response = receiptResponse(probe.response);
      if (!response) throw serviceUnavailable();
      return jsonNoStore(response, 200);
    }
    if (probe?.status === "conflict") {
      throw new ApiError(
        409,
        "idempotency_conflict",
        "Idempotency-Key đã dùng cho nội dung khác.",
      );
    }

    const campaign = await getCampaignState(validation.value.campaignSlug);
    if (!campaign.open) {
      throw new ApiError(403, "campaign_closed", "Chiến dịch đã đóng.");
    }

    if (!getResendConfig() || !getAdminNotifyTo()) throw unconfigured();
    await assertRetentionHealthy();

    const ip = extractClientIp(request.headers, getTrustedProxy());
    const result = await rpc<SubmitResult>("submit_application", {
      p_campaign_slug: validation.value.campaignSlug,
      p_name: validation.value.name,
      p_email: validation.value.email,
      p_email_hash: emailRateKey(validation.value.emailNormalized),
      p_ip_hash: ipRateKey(ip),
      p_motivation: validation.value.motivation,
      p_consent_at: new Date().toISOString(),
      p_idem_scope: scope,
      p_idem_key_hash: keyHash,
      p_request_hash: requestHash,
      p_admin_to: getAdminNotifyTo() ?? "",
      p_idem_ttl_seconds: 86_400,
    });

    if (result?.outcome === "created" || result?.outcome === "replay") {
      const response = receiptResponse(result.response);
      if (!response) throw serviceUnavailable();
      return jsonNoStore(response, result.outcome === "created" ? 201 : 200);
    }
    if (result?.outcome === "campaign_closed") {
      throw new ApiError(403, "campaign_closed", "Chiến dịch đã đóng.");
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
