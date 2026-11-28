import test from "node:test";
import assert from "node:assert/strict";

import {
  BACKOFF_SECONDS,
  CUTOFF_MS,
  isLeaseExpired,
  isPastCutoff,
  MAX_ATTEMPTS,
  nextAttemptDelay,
  outboxKeys,
  renderEmailText,
} from "../../src/lib/server/outbox";

test("backoff 1m/5m/30m/2h/12h, hết lượt ở lần thứ 6", () => {
  assert.equal(BACKOFF_SECONDS.length, MAX_ATTEMPTS - 1);
  assert.equal(nextAttemptDelay(0), 60);
  assert.equal(nextAttemptDelay(1), 60);
  assert.equal(nextAttemptDelay(2), 300);
  assert.equal(nextAttemptDelay(3), 1800);
  assert.equal(nextAttemptDelay(4), 7200);
  assert.equal(nextAttemptDelay(5), 43_200);
  assert.equal(nextAttemptDelay(6), null);
  assert.equal(nextAttemptDelay(99), null);
});

test("cutoff 24h kể từ lần thử đầu", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  assert.equal(isPastCutoff({ first_attempt_at: null }, now), false);
  assert.equal(
    isPastCutoff({ first_attempt_at: "2026-11-19T00:00:01.000Z" }, now),
    false,
  );
  assert.equal(
    isPastCutoff({ first_attempt_at: "2026-11-19T00:00:00.000Z" }, now),
    true,
  );
  assert.equal(CUTOFF_MS, 24 * 60 * 60 * 1000);
  assert.equal(isPastCutoff({ first_attempt_at: "bad" }, now), false);
});

test("lease: null/hết hạn/quá khứ coi như mất lease", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  assert.equal(isLeaseExpired({ lease_until: null }, now), true);
  assert.equal(isLeaseExpired({ lease_until: "2026-11-20T00:00:00.000Z" }, now), true);
  assert.equal(isLeaseExpired({ lease_until: "2026-11-19T23:59:59.000Z" }, now), true);
  assert.equal(isLeaseExpired({ lease_until: "2026-11-20T00:02:00.000Z" }, now), false);
  assert.equal(isLeaseExpired({ lease_until: "garbage" }, now), true);
});

test("logical key: admin theo id, confirmation theo hash+epoch+generation", () => {
  assert.equal(outboxKeys.adminRequest("r1"), "admin-request:r1");
  assert.equal(outboxKeys.adminApplication("a1"), "admin-app:a1");
  assert.equal(
    outboxKeys.confirmation("request_received", "hash", "1700000000", 2),
    "confirm:request_received:hash:1700000000:2",
  );
});

test("nội dung email confirmation chứa mã tham chiếu", () => {
  const request = renderEmailText("request_confirmation", { reference: "FRM-ABC" });
  assert.match(request, /FRM-ABC/);
  const application = renderEmailText("application_confirmation", {
    reference: "REC-XYZ",
  });
  assert.match(application, /REC-XYZ/);
});

test("email admin notify chỉ nêu kind/campaign, không lộ PII", () => {
  const text = renderEmailText("admin_request_notify", {
    reference: "FRM-ABC",
    kind: "mentor",
    email: "user@example.test",
    name: "Nguyen Van A",
  });
  assert.match(text, /FRM-ABC/);
  assert.match(text, /mentor/);
  assert.equal(text.includes("user@example.test"), false);
  assert.equal(text.includes("Nguyen Van A"), false);
});

test("payload thiếu reference và kind lạ vẫn render an toàn", () => {
  const text = renderEmailText("unknown_kind", {});
  assert.equal(typeof text, "string");
  assert.ok(text.length > 0);
  assert.match(renderEmailText("request_confirmation", {}), /không có mã/);
});
