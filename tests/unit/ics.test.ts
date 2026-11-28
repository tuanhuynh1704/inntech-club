import test from "node:test";
import assert from "node:assert/strict";

import type { CalDate } from "../../src/data/opportunity-hub";
import { buildIcsCalendar, foldIcsLine } from "../../src/lib/calendar/ics";

const NOW = Date.UTC(2026, 10, 1, 3, 4, 5);
const options = { now: NOW };

function lines(calendar: string): string[] {
  return calendar.split("\r\n");
}

test("lịch rỗng vẫn hợp lệ và kết thúc bằng CRLF", () => {
  const calendar = buildIcsCalendar([], options);
  assert.ok(calendar.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(calendar.endsWith("END:VCALENDAR\r\n"));
  assert.ok(calendar.includes("VERSION:2.0\r\n"));
  assert.ok(calendar.includes("PRODID:-//Inntech Club//Opportunities//VI\r\n"));
  assert.ok(calendar.includes("X-WR-TIMEZONE:Asia/Ho_Chi_Minh\r\n"));
  assert.equal(calendar.includes("BEGIN:VEVENT"), false);
});

test("all-day dùng VALUE=DATE và DTEND là ngày kế tiếp", () => {
  const calDate: CalDate = { kind: "all-day", date: "2026-11-20" };
  const calendar = buildIcsCalendar(
    [
      {
        id: "event-demo",
        title: "Ngày hội",
        description: "Mô tả",
        url: "https://club.example/opportunity-hub#su-kien",
        calDate,
      },
    ],
    options,
  );
  const body = lines(calendar);
  assert.ok(body.includes("UID:event-demo@inntech-club"));
  assert.ok(body.includes("DTSTAMP:20261101T030405Z"));
  assert.ok(body.includes("DTSTART;VALUE=DATE:20261120"));
  assert.ok(body.includes("DTEND;VALUE=DATE:20261121"));
  assert.ok(body.includes("URL:https://club.example/opportunity-hub#su-kien"));
});

test("timed xuất giờ UTC; thiếu end thì +60 phút", () => {
  const withEnd: CalDate = {
    kind: "timed",
    start: "2026-11-20T14:00:00+07:00",
    end: "2026-11-20T16:00:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const withoutEnd: CalDate = {
    kind: "timed",
    start: "2026-11-20T14:00:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
  };

  const calendar = buildIcsCalendar(
    [
      { id: "with-end", title: "Có end", url: "https://x.example/a", calDate: withEnd },
      {
        id: "no-end",
        title: "Không end",
        url: "https://x.example/b",
        calDate: withoutEnd,
      },
    ],
    options,
  );
  const body = lines(calendar);
  assert.ok(body.includes("DTSTART:20261120T070000Z"));
  assert.ok(body.includes("DTEND:20261120T090000Z"));
  assert.ok(body.includes("DTEND:20261120T080000Z"));
});

test("deadline có DTSTART = DTEND = thời điểm", () => {
  const calDate: CalDate = {
    kind: "deadline",
    at: "2026-11-20T17:00:00+07:00",
    timezone: "Asia/Ho_Chi_Minh",
  };
  const calendar = buildIcsCalendar(
    [{ id: "deadline-1", title: "Hạn nộp", url: "https://x.example/c", calDate }],
    options,
  );
  const body = lines(calendar);
  const starts = body.filter((line) => line.startsWith("DTSTART:"));
  const ends = body.filter((line) => line.startsWith("DTEND:"));
  assert.deepEqual(starts, ["DTSTART:20261120T100000Z"]);
  assert.deepEqual(ends, ["DTEND:20261120T100000Z"]);
});

test("escape SUMMARY/DESCRIPTION đúng RFC 5545", () => {
  const calendar = buildIcsCalendar(
    [
      {
        id: "escape",
        title: "A; B, C\\D\nE",
        description: "Dòng 1\r\nDòng 2",
        url: "https://x.example/d",
        calDate: { kind: "all-day", date: "2026-11-20" },
      },
    ],
    options,
  );
  const body = lines(calendar);
  assert.ok(body.includes("SUMMARY:A\\; B\\, C\\\\D\\nE"));
  assert.ok(body.includes("DESCRIPTION:Dòng 1\\nDòng 2"));
});

test("gấp dòng ≤75 octet và không cắt giữa ký tự multibyte", () => {
  const longTitle = "Sự kiện công nghệ và khởi nghiệp ".repeat(6).trim();
  const folded = foldIcsLine(`SUMMARY:${longTitle}`);
  const physical = folded.split("\r\n");
  const encoder = new TextEncoder();

  for (const line of physical) {
    assert.ok(encoder.encode(line).length <= 75, `dòng quá dài: ${line}`);
  }
  for (let index = 1; index < physical.length; index += 1) {
    assert.ok(physical[index].startsWith(" "));
  }
  const unfolded = physical
    .map((line, index) => (index === 0 ? line : line.slice(1)))
    .join("");
  assert.equal(unfolded, `SUMMARY:${longTitle}`);
});
