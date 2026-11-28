import type { CalDate } from "@/data/opportunity-hub";

/**
 * Toàn bộ phép tính lịch cho Opportunity Hub, thuần (không `next/*`).
 * Múi giờ duy nhất: Asia/Ho_Chi_Minh (UTC+7, không có DST từ 1975).
 */
export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export type OpportunityState = "upcoming" | "ongoing" | "past";

export type ResolvedWindow = {
  start: number;
  end: number;
  allDay: boolean;
};

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?$/;
const OFFSET_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})$/;

function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

function isRealTime(hour: number, minute: number, second: number): boolean {
  return hour <= 23 && minute <= 59 && second <= 59;
}

/** `YYYY-MM-DD` → ms UTC của 00:00 giờ Việt Nam; null nếu không hợp lệ. */
export function parseLocalDate(value: string): number | null {
  const match = DATE_RE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isRealDate(year, month, day)) return null;
  return Date.UTC(year, month - 1, day) - VN_OFFSET_MS;
}

/**
 * RFC3339 (có offset hoặc `Z`) hoặc datetime địa phương không offset
 * (hiểu là Asia/Ho_Chi_Minh) → ms UTC; null nếu không hợp lệ.
 */
export function parseInstant(value: string): number | null {
  const offsetMatch = OFFSET_DATETIME_RE.exec(value);
  if (offsetMatch) {
    const year = Number(offsetMatch[1]);
    const month = Number(offsetMatch[2]);
    const day = Number(offsetMatch[3]);
    const hour = Number(offsetMatch[4]);
    const minute = Number(offsetMatch[5]);
    const second = Number(offsetMatch[6] ?? 0);
    if (
      !isRealDate(year, month, day) ||
      !isRealTime(hour, minute, second)
    ) {
      return null;
    }
    const millisecond = Number((offsetMatch[7] ?? "0").slice(0, 3).padEnd(3, "0"));
    const base = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
    const zone = offsetMatch[8];
    if (zone === "Z") return base;
    const sign = zone.startsWith("-") ? -1 : 1;
    const [zoneHour, zoneMinute] = zone.slice(1).split(":").map(Number);
    if (!isRealTime(zoneHour, zoneMinute, 0)) return null;
    return base - sign * (zoneHour * 60 + zoneMinute) * 60 * 1000;
  }

  const localMatch = LOCAL_DATETIME_RE.exec(value);
  if (localMatch) {
    const year = Number(localMatch[1]);
    const month = Number(localMatch[2]);
    const day = Number(localMatch[3]);
    const hour = Number(localMatch[4]);
    const minute = Number(localMatch[5]);
    const second = Number(localMatch[6] ?? 0);
    if (
      !isRealDate(year, month, day) ||
      !isRealTime(hour, minute, second)
    ) {
      return null;
    }
    const millisecond = Number((localMatch[7] ?? "0").slice(0, 3).padEnd(3, "0"));
    return (
      Date.UTC(year, month - 1, day, hour, minute, second, millisecond) -
      VN_OFFSET_MS
    );
  }

  return null;
}

/** Cửa sổ thời gian hiệu lực; null nếu `calDate` hỏng. */
export function resolveWindow(calDate: CalDate): ResolvedWindow | null {
  if (calDate.kind === "all-day") {
    const start = parseLocalDate(calDate.date);
    if (start === null) return null;
    return { start, end: start + DAY_MS, allDay: true };
  }

  if (calDate.kind === "timed") {
    const start = parseInstant(calDate.start);
    const end = calDate.end === undefined ? null : parseInstant(calDate.end);
    if (start === null || (calDate.end !== undefined && end === null)) {
      return null;
    }
    if (end !== null && end < start) return null;
    return { start, end: end ?? start, allDay: false };
  }

  const at = parseInstant(calDate.at);
  if (at === null) return null;
  return { start: at, end: at, allDay: false };
}

export function deriveState(
  calDate: CalDate,
  now: number,
): OpportunityState | null {
  const window = resolveWindow(calDate);
  if (!window) return null;
  if (now < window.start) return "upcoming";
  if (window.end > window.start && now < window.end) return "ongoing";
  return "past";
}

/** Mốc sắp xếp tăng dần; mục hỏng xuống cuối. */
export function sortKey(calDate: CalDate): number {
  return resolveWindow(calDate)?.start ?? Number.POSITIVE_INFINITY;
}

/** Lần chuyển trạng thái kế tiếp (bắt đầu hoặc kết thúc) sau `now`. */
export function nextBoundary(calDate: CalDate, now: number): number | null {
  const window = resolveWindow(calDate);
  if (!window) return null;
  if (now < window.start) return window.start;
  if (window.end > now && window.end > window.start) return window.end;
  return null;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

type VnParts = {
  date: string;
  time: string;
};

function vnParts(instant: number): VnParts {
  const shifted = new Date(instant + VN_OFFSET_MS);
  const date = `${pad(shifted.getUTCDate())}/${pad(
    shifted.getUTCMonth() + 1,
  )}/${shifted.getUTCFullYear()}`;
  const time = `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`;
  return { date, time };
}

/** Nhãn tiếng Việt cố định, không phụ thuộc locale của máy chạy. */
export function formatVnLabel(calDate: CalDate): string {
  if (calDate.kind === "all-day") {
    const match = DATE_RE.exec(calDate.date);
    if (!match) return calDate.date;
    return `${match[3]}/${match[2]}/${match[1]}`;
  }

  if (calDate.kind === "deadline") {
    const at = parseInstant(calDate.at);
    if (at === null) return "Hạn chót";
    const parts = vnParts(at);
    return `Hạn chót · ${parts.date} · ${parts.time}`;
  }

  const start = parseInstant(calDate.start);
  const end = calDate.end === undefined ? null : parseInstant(calDate.end);
  if (start === null) return calDate.start;
  const startParts = vnParts(start);
  if (end === null || end === start) {
    return `${startParts.date} · ${startParts.time}`;
  }
  const endParts = vnParts(end);
  if (endParts.date === startParts.date) {
    return `${startParts.date} · ${startParts.time}–${endParts.time}`;
  }
  return `${startParts.date} · ${startParts.time} – ${endParts.date} · ${endParts.time}`;
}
