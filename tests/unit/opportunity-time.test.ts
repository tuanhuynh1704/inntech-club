import test from "node:test";
import assert from "node:assert/strict";

import type { CalDate } from "../../src/data/opportunity-hub";
import {
  DAY_MS,
  deriveState,
  formatVnLabel,
  nextBoundary,
  parseInstant,
  parseLocalDate,
  resolveWindow,
  sortKey,
} from "../../src/lib/calendar/opportunity-time";

/* 2026-11-20 00:00 +07 == 2026-11-19 17:00Z */
const DAY_START = Date.UTC(2026, 10, 19, 17, 0, 0);

test("parseLocalDate đọc đúng nửa đêm giờ Việt Nam", () => {
  assert.equal(parseLocalDate("2026-11-20"), DAY_START);
  assert.equal(parseLocalDate("2026-02-30"), null);
  assert.equal(parseLocalDate("2026-13-01"), null);
  assert.equal(parseLocalDate("2026-1-1"), null);
  assert.equal(parseLocalDate("hôm nay"), null);
});

test("parseInstant hỗ trợ offset, Z và datetime địa phương +07", () => {
  const expected = Date.UTC(2026, 10, 20, 7, 0, 0);
  assert.equal(parseInstant("2026-11-20T14:00:00+07:00"), expected);
  assert.equal(parseInstant("2026-11-20T07:00:00Z"), expected);
  assert.equal(parseInstant("2026-11-20T14:00"), expected);
  assert.equal(parseInstant("2026-11-20T14:00:00.250+07:00"), expected + 250);
  assert.equal(parseInstant("2026-11-20T25:00:00Z"), null);
  assert.equal(parseInstant("2026-11-20"), null);
  assert.equal(parseInstant("2026-11-20T14:00:00+25:00"), null);
});

test("all-day chiếm trọn ngày, endExclusive sang hôm sau", () => {
  const calDate: CalDate = { kind: "all-day", date: "2026-11-20" };
  const window = resolveWindow(calDate);
  assert.deepEqual(window, {
    start: DAY_START,
    end: DAY_START + DAY_MS,
    allDay: true,
  });

  assert.equal(deriveState(calDate, DAY_START - 1), "upcoming");
  assert.equal(deriveState(calDate, DAY_START), "ongoing");
  assert.equal(deriveState(calDate, DAY_START + DAY_MS - 1), "ongoing");
  assert.equal(deriveState(calDate, DAY_START + DAY_MS), "past");
});

test("timed không có end là một mốc tức thời", () => {
  const calDate: CalDate = {
    kind: "timed",
    start: "2026-11-20T14:00:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const start = Date.UTC(2026, 10, 20, 7, 0, 0);
  assert.equal(deriveState(calDate, start - 1), "upcoming");
  assert.equal(deriveState(calDate, start), "past");
});

test("timed có end chạy ongoing đến hết end (exclusive)", () => {
  const calDate: CalDate = {
    kind: "timed",
    start: "2026-11-20T14:00:00+07:00",
    end: "2026-11-20T16:00:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const start = Date.UTC(2026, 10, 20, 7, 0, 0);
  const end = Date.UTC(2026, 10, 20, 9, 0, 0);
  assert.equal(deriveState(calDate, start - 1), "upcoming");
  assert.equal(deriveState(calDate, start), "ongoing");
  assert.equal(deriveState(calDate, end - 1), "ongoing");
  assert.equal(deriveState(calDate, end), "past");
});

test("deadline chỉ upcoming trước mốc, sau đó past (không ongoing)", () => {
  const calDate: CalDate = {
    kind: "deadline",
    at: "2026-11-20T17:00:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const at = Date.UTC(2026, 10, 20, 10, 0, 0);
  assert.equal(deriveState(calDate, at - 1), "upcoming");
  assert.equal(deriveState(calDate, at), "past");
});

test("dữ liệu hỏng không tạo trạng thái", () => {
  const bad: CalDate = { kind: "all-day", date: "2026-02-31" };
  assert.equal(resolveWindow(bad), null);
  assert.equal(deriveState(bad, Date.now()), null);
  assert.equal(sortKey(bad), Number.POSITIVE_INFINITY);
  assert.equal(nextBoundary(bad, Date.now()), null);
});

test("sortKey và nextBoundary trả mốc thời gian tăng dần", () => {
  const a: CalDate = { kind: "all-day", date: "2026-11-21" };
  const b: CalDate = { kind: "all-day", date: "2026-11-20" };
  assert.ok(sortKey(b) < sortKey(a));

  assert.equal(nextBoundary(b, DAY_START - 1), DAY_START);
  assert.equal(nextBoundary(b, DAY_START), DAY_START + DAY_MS);
  assert.equal(nextBoundary(b, DAY_START + DAY_MS), null);
});

test("formatVnLabel xuất nhãn tiếng Việt ổn định", () => {
  assert.equal(
    formatVnLabel({ kind: "all-day", date: "2026-11-20" }),
    "20/11/2026",
  );
  assert.equal(
    formatVnLabel({
      kind: "timed",
      start: "2026-11-20T14:00:00+07:00",
      end: "2026-11-20T16:30:00+07:00",
      timezone: "Asia/Ho_Chi_Minh",
    }),
    "20/11/2026 · 14:00–16:30",
  );
  assert.equal(
    formatVnLabel({
      kind: "deadline",
      at: "2026-11-20T17:00:00+07:00",
      timezone: "Asia/Ho_Chi_Minh",
    }),
    "Hạn chót · 20/11/2026 · 17:00",
  );
});
