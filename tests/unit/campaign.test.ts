import test from "node:test";
import assert from "node:assert/strict";

import {
  closedCampaign,
  evaluateCampaign,
  type CampaignRow,
} from "../../src/lib/server/campaigns";

const ROW: CampaignRow = {
  slug: "test-open-campaign",
  status: "published",
  opens_at: "2026-01-01T00:00:00+07:00",
  closes_at: "2026-12-31T23:59:59+07:00",
  timezone: "Asia/Ho_Chi_Minh",
};

test("campaign published trong cửa sổ → open", () => {
  const state = evaluateCampaign(ROW, new Date("2026-06-01T00:00:00Z"));
  assert.equal(state.open, true);
  assert.equal(state.slug, "test-open-campaign");
  assert.equal(state.timezone, "Asia/Ho_Chi_Minh");
});

test("cửa sổ là [opens, closes): đúng opens_at mở, đúng closes_at đóng", () => {
  assert.equal(
    evaluateCampaign(ROW, new Date("2026-01-01T00:00:00+07:00")).open,
    true,
  );
  assert.equal(
    evaluateCampaign(ROW, new Date("2026-12-31T23:59:59+07:00")).open,
    false,
  );
});

test("ngoài cửa sổ hoặc chưa published → closed", () => {
  assert.equal(
    evaluateCampaign(ROW, new Date("2025-12-31T23:59:59+07:00")).open,
    false,
  );
  assert.equal(
    evaluateCampaign({ ...ROW, status: "draft" }, new Date("2026-06-01T00:00:00Z"))
      .open,
    false,
  );
  assert.equal(
    evaluateCampaign({ ...ROW, status: "archived" }, new Date("2026-06-01T00:00:00Z"))
      .open,
    false,
  );
});

test("ngày không hợp lệ fail-closed", () => {
  const state = evaluateCampaign(
    { ...ROW, opens_at: "not-a-date" },
    new Date("2026-06-01T00:00:00Z"),
  );
  assert.equal(state.open, false);
});

test("thiếu campaign → missing + closed", () => {
  const state = evaluateCampaign(null, new Date("2026-06-01T00:00:00Z"));
  assert.equal(state.open, false);
  assert.equal(state.status, "missing");
});

test("closedCampaign mặc định timezone Việt Nam", () => {
  const state = closedCampaign("x", "error");
  assert.equal(state.open, false);
  assert.equal(state.status, "error");
  assert.equal(state.timezone, "Asia/Ho_Chi_Minh");
});

test("timezone null trong DB dùng mặc định", () => {
  const state = evaluateCampaign(
    { ...ROW, timezone: null },
    new Date("2026-06-01T00:00:00Z"),
  );
  assert.equal(state.timezone, "Asia/Ho_Chi_Minh");
});
