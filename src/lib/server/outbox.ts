/**
 * Outbox processor (Wave 3A): claim/lease 2m + heartbeat 30s + fencing token.
 * Gửi email NGOÀI transaction; ack/retry chỉ khi lease_token còn khớp.
 * Backoff 1m/5m/30m/2h/12h, tối đa 6 lần, cutoff first_attempt_at + 24h.
 */

import { randomUUID } from "node:crypto";

import { updateRows, rpc } from "@/lib/server/supabase-rest";
import { sendEmail } from "@/lib/server/resend";

export const MAX_ATTEMPTS = 6;
export const LEASE_SECONDS = 120;
export const HEARTBEAT_MS = 30_000;
export const CUTOFF_MS = 24 * 60 * 60 * 1000;
export const BACKOFF_SECONDS = [60, 300, 1800, 7200, 43_200] as const;

export type OutboxMessage = {
  id: string;
  logical_key: string;
  kind: string;
  request_id: string | null;
  application_id: string | null;
  to_email: string;
  subject: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  next_attempt_at: string;
  lease_until: string | null;
  lease_token: string | null;
  first_attempt_at: string | null;
  last_error: string | null;
};

export type OutboxRunResult = {
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
};

export function nextAttemptDelay(attempts: number): number | null {
  if (attempts >= MAX_ATTEMPTS) return null;
  if (attempts < 1) return BACKOFF_SECONDS[0];
  return BACKOFF_SECONDS[attempts - 1] ?? null;
}

export function isPastCutoff(
  message: Pick<OutboxMessage, "first_attempt_at">,
  now: Date,
): boolean {
  if (!message.first_attempt_at) return false;
  const started = Date.parse(message.first_attempt_at);
  if (!Number.isFinite(started)) return false;
  return now.getTime() - started >= CUTOFF_MS;
}

export function isLeaseExpired(
  message: Pick<OutboxMessage, "lease_until">,
  now: Date,
): boolean {
  if (!message.lease_until) return true;
  const until = Date.parse(message.lease_until);
  return !Number.isFinite(until) || until <= now.getTime();
}

export const outboxKeys = {
  adminRequest: (requestId: string) => `admin-request:${requestId}`,
  adminApplication: (applicationId: string) => `admin-app:${applicationId}`,
  confirmation: (
    template: string,
    emailHash: string,
    epoch: string,
    generation: number,
  ) => `confirm:${template}:${emailHash}:${epoch}:${generation}`,
};

export function renderEmailText(
  kind: string,
  payload: Record<string, unknown>,
): string {
  const reference =
    typeof payload.reference === "string" ? payload.reference : "(không có mã)";

  switch (kind) {
    case "request_confirmation":
      return [
        "INNTECH CLUB đã nhận yêu cầu của bạn.",
        `Mã yêu cầu: ${reference}.`,
        "Chúng tôi sẽ phản hồi qua email này trong thời gian sớm nhất.",
      ].join("\n");
    case "application_confirmation":
      return [
        "INNTECH CLUB đã nhận đơn ứng tuyển của bạn.",
        `Mã đơn: ${reference}.`,
        "Kết quả sẽ được thông báo qua email này.",
      ].join("\n");
    case "admin_request_notify":
      return [
        "Có yêu cầu mới từ website.",
        `Mã: ${reference}.`,
        `Loại: ${typeof payload.kind === "string" ? payload.kind : "unknown"}.`,
      ].join("\n");
    case "admin_application_notify":
      return [
        "Có đơn ứng tuyển mới từ website.",
        `Mã: ${reference}.`,
        `Chiến dịch: ${
          typeof payload.campaignSlug === "string" ? payload.campaignSlug : "unknown"
        }.`,
      ].join("\n");
    default:
      return `Thông báo từ INNTECH CLUB — ${reference}.`;
  }
}

function ackFilter(id: string, token: string): string {
  return `id=eq.${encodeURIComponent(id)}&lease_token=eq.${encodeURIComponent(token)}`;
}

async function markSent(
  message: OutboxMessage,
  token: string,
  providerMessageId: string | null,
  now: Date,
): Promise<boolean> {
  const rows = await updateRows(
    "outbox_messages",
    ackFilter(message.id, token),
    {
      status: "sent",
      provider_message_id: providerMessageId,
      lease_token: null,
      lease_until: null,
      last_error: null,
      next_attempt_at: now.toISOString(),
      updated_at: now.toISOString(),
    },
  );
  if (rows.length === 0) return false;

  const cooldown = message.payload.cooldown;
  if (cooldown && typeof cooldown === "object") {
    const record = cooldown as Record<string, unknown>;
    const emailHash = record.emailHash;
    const template = record.template;
    if (typeof emailHash === "string" && typeof template === "string") {
      await updateRows(
        "notification_cooldowns",
        `email_hash=eq.${encodeURIComponent(emailHash)}&template=eq.${encodeURIComponent(template)}`,
        { last_sent_at: now.toISOString() },
      ).catch(() => undefined);
    }
  }

  return true;
}

async function markRetry(
  message: OutboxMessage,
  token: string,
  now: Date,
): Promise<"retried" | "failed" | "skipped"> {
  const delay = nextAttemptDelay(message.attempts);
  const failed = delay === null;
  const rows = await updateRows(
    "outbox_messages",
    ackFilter(message.id, token),
    {
      status: failed ? "failed" : "pending",
      lease_token: null,
      lease_until: null,
      last_error: failed
        ? "max_attempts_reached"
        : `send_failed_${message.attempts}`,
      next_attempt_at: failed
        ? now.toISOString()
        : new Date(now.getTime() + delay * 1000).toISOString(),
      updated_at: now.toISOString(),
    },
  );
  if (rows.length === 0) return "skipped";
  return failed ? "failed" : "retried";
}

async function markUncertain(
  message: OutboxMessage,
  token: string,
  now: Date,
): Promise<boolean> {
  const rows = await updateRows(
    "outbox_messages",
    ackFilter(message.id, token),
    {
      status: "failed_uncertain",
      lease_token: null,
      lease_until: null,
      last_error: "send_cutoff_24h",
      updated_at: now.toISOString(),
    },
  );
  return rows.length > 0;
}

/**
 * Claim lô outbox và gửi. Token fencing bảo đảm worker cũ không ghi đè.
 * Không bao giờ gửi lại mù quá 24h kể từ lần thử đầu.
 */
export async function processOutbox(options?: {
  limit?: number;
  now?: Date;
  token?: string;
}): Promise<OutboxRunResult> {
  const now = options?.now ?? new Date();
  const token = options?.token ?? randomUUID();
  const limit = Math.max(1, Math.min(options?.limit ?? 20, 100));

  const claimed = await rpc<OutboxMessage[]>("claim_outbox", {
    p_limit: limit,
    p_lease_seconds: LEASE_SECONDS,
    p_token: token,
  });
  if (!Array.isArray(claimed)) {
    return { claimed: 0, sent: 0, retried: 0, failed: 0 };
  }

  const result: OutboxRunResult = {
    claimed: claimed.length,
    sent: 0,
    retried: 0,
    failed: 0,
  };

  const heartbeat = setInterval(() => {
    const leaseUntil = new Date(Date.now() + LEASE_SECONDS * 1000).toISOString();
    for (const message of claimed) {
      void updateRows(
        "outbox_messages",
        `id=eq.${encodeURIComponent(message.id)}&lease_token=eq.${encodeURIComponent(token)}`,
        { lease_until: leaseUntil, updated_at: new Date().toISOString() },
      ).catch(() => undefined);
    }
  }, HEARTBEAT_MS);

  try {
    for (const message of claimed) {
      if (isPastCutoff(message, now)) {
        if (await markUncertain(message, token, now)) result.failed += 1;
        continue;
      }

      const send = await sendEmail({
        outboxId: message.id,
        to: message.to_email,
        subject: message.subject,
        text: renderEmailText(message.kind, message.payload ?? {}),
      });

      if (send.ok) {
        if (await markSent(message, token, send.providerMessageId, now)) {
          result.sent += 1;
        }
        continue;
      }

      if (send.kind === "permanent") {
        const outcome = await markRetry(message, token, now);
        if (outcome === "failed") result.failed += 1;
        else if (outcome === "retried") result.retried += 1;
        continue;
      }

      const outcome = await markRetry(message, token, now);
      if (outcome === "failed") result.failed += 1;
      else if (outcome === "retried") result.retried += 1;
    }
  } finally {
    clearInterval(heartbeat);
  }

  return result;
}
