import test from "node:test";
import assert from "node:assert/strict";

import {
  assessRetentionHealth,
  isPurgeEligible,
  RETENTION_PURGE_DAYS,
  RETENTION_STALE_MINUTES,
} from "../../src/lib/server/retention";

const DAY = 24 * 60 * 60 * 1000;

test("purge eligibility đúng 90 ngày (DB: purge_after = created_at + 90d)", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  assert.equal(RETENTION_PURGE_DAYS, 90);
  assert.equal(
    isPurgeEligible(new Date(now.getTime() - 89 * DAY), now),
    false,
  );
  assert.equal(
    isPurgeEligible(new Date(now.getTime() - 90 * DAY), now),
    true,
  );
  assert.equal(
    isPurgeEligible(new Date(now.getTime() - 91 * DAY), now),
    true,
  );
  assert.equal(isPurgeEligible(now, new Date(now.getTime() - 1)), false);
});

test("health: chưa từng chạy hoặc timestamp rác → never_ran", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  assert.equal(
    assessRetentionHealth({ lastSuccessAt: null, active: true, now }).reason,
    "never_ran",
  );
  assert.equal(
    assessRetentionHealth({ lastSuccessAt: "not-a-date", active: true, now }).reason,
    "never_ran",
  );
});

test("health: quá 15 phút → stale", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  const stale = new Date(
    now.getTime() - (RETENTION_STALE_MINUTES + 1) * 60 * 1000,
  ).toISOString();
  const health = assessRetentionHealth({ lastSuccessAt: stale, active: true, now });
  assert.equal(health.healthy, false);
  assert.equal(health.reason, "stale");
});

test("health: đúng ngưỡng 15 phút vẫn healthy (chỉ stale khi vượt)", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  const boundary = new Date(
    now.getTime() - RETENTION_STALE_MINUTES * 60 * 1000,
  ).toISOString();
  const health = assessRetentionHealth({
    lastSuccessAt: boundary,
    active: true,
    now,
  });
  assert.equal(health.healthy, true);
  assert.equal(health.reason, "ok");
});

test("health: cron chạy nhưng flag inactive → 503-worthy", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  const recent = new Date(now.getTime() - 60 * 1000).toISOString();
  const health = assessRetentionHealth({
    lastSuccessAt: recent,
    active: false,
    now,
  });
  assert.equal(health.healthy, false);
  assert.equal(health.reason, "inactive");
  assert.equal(health.active, false);
});

test("health: success gần đây + active → ok", () => {
  const now = new Date("2026-11-20T00:00:00.000Z");
  const recent = new Date(now.getTime() - 60 * 1000).toISOString();
  const health = assessRetentionHealth({
    lastSuccessAt: recent,
    active: true,
    now,
  });
  assert.equal(health.healthy, true);
  assert.equal(health.reason, "ok");
  assert.equal(health.lastSuccessAt, recent);
});
