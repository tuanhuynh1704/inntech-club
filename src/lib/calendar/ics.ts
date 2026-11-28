import type { CalDate } from "@/data/opportunity-hub";

import {
  DAY_MS,
  VN_OFFSET_MS,
  resolveWindow,
} from "./opportunity-time";

/**
 * Bộ serialize ICS thuần (RFC 5545), không phụ thuộc `next/*`.
 * Đầu ra luôn CRLF, dòng ≤75 octet và không cắt giữa ký tự multibyte.
 */
export type IcsEventInput = {
  id: string;
  title: string;
  description?: string;
  /** URL tuyệt đối trỏ về anchor của item trên trang. */
  url: string;
  calDate: CalDate;
};

export type BuildIcsOptions = {
  /** Mốc DTSTAMP; mặc định Date.now() để route lấy thời điểm tạo. */
  now?: number;
};

const PRODID = "-//Inntech Club//Opportunities//VI";
const TIMEZONE = "Asia/Ho_Chi_Minh";

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

function utcStamp(instant: number): string {
  const date = new Date(instant);
  return `${pad(date.getUTCFullYear(), 4)}${pad(
    date.getUTCMonth() + 1,
  )}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(
    date.getUTCMinutes(),
  )}${pad(date.getUTCSeconds())}Z`;
}

/** Ngày theo giờ Việt Nam (dùng cho VALUE=DATE). */
function vnDateStamp(instant: number): string {
  const date = new Date(instant + VN_OFFSET_MS);
  return `${pad(date.getUTCFullYear(), 4)}${pad(
    date.getUTCMonth() + 1,
  )}${pad(date.getUTCDate())}`;
}

function escapeText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();

/** Gấp dòng ở 75 octet; dòng nối bắt đầu bằng một space. */
export function foldIcsLine(line: string): string {
  const segments: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      segments.push(current);
      current = ` ${char}`;
      bytes = 1 + size;
    } else {
      current += char;
      bytes += size;
    }
  }
  segments.push(current);
  return segments.join("\r\n");
}

function buildEvent(event: IcsEventInput, now: number): string | null {
  const window = resolveWindow(event.calDate);
  if (!window) return null;

  const lines = [
    "BEGIN:VEVENT",
    `UID:${event.id}@inntech-club`,
    `DTSTAMP:${utcStamp(now)}`,
  ];

  if (event.calDate.kind === "all-day") {
    lines.push(`DTSTART;VALUE=DATE:${vnDateStamp(window.start)}`);
    lines.push(`DTEND;VALUE=DATE:${vnDateStamp(window.start + DAY_MS)}`);
  } else if (event.calDate.kind === "timed") {
    /* DTEND độc quyền; không có end thì mặc định +60 phút. */
    const endInstant =
      event.calDate.end === undefined
        ? window.start + 60 * 60 * 1000
        : window.end;
    lines.push(`DTSTART:${utcStamp(window.start)}`);
    lines.push(`DTEND:${utcStamp(endInstant)}`);
  } else {
    lines.push(`DTSTART:${utcStamp(window.start)}`);
    lines.push(`DTEND:${utcStamp(window.end)}`);
  }

  lines.push(`SUMMARY:${escapeText(event.title)}`);
  if (event.description) {
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  }
  if (/^https?:\/\//i.test(event.url)) {
    lines.push(`URL:${event.url}`);
  }
  lines.push("END:VEVENT");

  return lines.map(foldIcsLine).join("\r\n");
}

export function buildIcsCalendar(
  events: IcsEventInput[],
  options: BuildIcsOptions = {},
): string {
  const now = options.now ?? Date.now();
  const body = events
    .map((event) => buildEvent(event, now))
    .filter((value): value is string => value !== null);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    `X-WR-TIMEZONE:${TIMEZONE}`,
    ...body,
    "END:VCALENDAR",
  ];

  return `${lines.join("\r\n")}\r\n`;
}
