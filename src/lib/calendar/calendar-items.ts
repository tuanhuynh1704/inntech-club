import type { CalDate, OpportunityItem } from "@/data/opportunity-hub";
import { opportunityAnchorPath, opportunityRecords } from "@/lib/opportunity/anchors";

import { resolveWindow } from "./opportunity-time";

/**
 * Bản rút gọn an toàn để serialize sang client: chỉ item có `calDate` hợp lệ,
 * không phải dữ liệu mẫu. Item mẫu không bao giờ vào lịch/ICS.
 */
export type CalendarItem = {
  id: string;
  title: string;
  description: string;
  category: string;
  calDate: CalDate;
  href?: string;
  anchorUrl: string;
};

export function isCalendarEligible(item: OpportunityItem): boolean {
  if (!item.calDate) return false;
  if (item.sample === true || item.status === "sample") return false;
  return resolveWindow(item.calDate) !== null;
}

function safeExternalHref(href: string | undefined): string | undefined {
  if (!href) return undefined;
  return /^https?:\/\//i.test(href) ? href : undefined;
}

const items: CalendarItem[] = [];
const seen = new Set<string>();

for (const record of opportunityRecords) {
  const { item, anchor } = record;
  if (!isCalendarEligible(item) || !item.calDate) continue;
  if (seen.has(item.id)) {
    throw new Error(`[calendar] Item trùng id "${item.id}".`);
  }
  seen.add(item.id);
  items.push({
    id: item.id,
    title: item.title,
    description: item.description,
    category: item.category,
    calDate: item.calDate,
    href: safeExternalHref(item.href),
    anchorUrl: opportunityAnchorPath(anchor),
  });
}

export function getCalendarItems(): CalendarItem[] {
  return items;
}

export function findCalendarItem(id: string): CalendarItem | undefined {
  return items.find((item) => item.id === id);
}
