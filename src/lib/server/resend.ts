/**
 * Resend HTTP client (Wave 3A).
 * - Không gửi khi thiếu env.
 * - Idempotency-Key: outbox:<id>.
 * - Timeout, map 2xx/409/4xx/5xx; không log body/PII.
 */

import { getResendConfig } from "@/lib/server/env";

export type OutgoingEmail = {
  outboxId: string;
  to: string;
  subject: string;
  text: string;
};

export type SendEmailResult =
  | { ok: true; providerMessageId: string | null; duplicate: boolean }
  | { ok: false; kind: "retryable" | "permanent" | "unconfigured"; status: number | null };

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function toHtml(text: string): string {
  return `<div>${escapeHtml(text).replace(/\r?\n/g, "<br />")}</div>`;
}

export async function sendEmail(message: OutgoingEmail): Promise<SendEmailResult> {
  const config = getResendConfig();
  if (!config) {
    return { ok: false, kind: "unconfigured", status: null };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
        "idempotency-key": `outbox:${message.outboxId}`,
      },
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: toHtml(message.text),
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (response.status === 409) {
      return { ok: true, providerMessageId: null, duplicate: true };
    }

    if (response.ok) {
      let providerMessageId: string | null = null;
      try {
        const payload = (await response.json()) as { id?: unknown };
        if (typeof payload.id === "string") providerMessageId = payload.id;
      } catch {
        providerMessageId = null;
      }
      return { ok: true, providerMessageId, duplicate: false };
    }

    if (response.status === 429 || response.status >= 500) {
      return { ok: false, kind: "retryable", status: response.status };
    }

    return { ok: false, kind: "permanent", status: response.status };
  } catch {
    return { ok: false, kind: "retryable", status: null };
  } finally {
    clearTimeout(timer);
  }
}
