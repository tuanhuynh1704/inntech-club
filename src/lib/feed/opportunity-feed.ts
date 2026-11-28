import { opportunityRecords } from "@/lib/opportunity/anchors";

import { selectLatestFeedEntries } from "./feed-selection";

/**
 * Nguồn dữ liệu RSS thuần. Chỉ item thật sự được duyệt (`feedPublication`),
 * có `feedPublishedAt` RFC3339 hợp lệ và không phải dữ liệu mẫu.
 */
export type FeedEntry = {
  id: string;
  title: string;
  description: string;
  /** Anchor tương đối trên /opportunity-hub, ví dụ `/opportunity-hub#su-kien`. */
  path: string;
  publishedAt: number;
};

const RFC3339_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function parsePublishedAt(value: string): number | null {
  if (!RFC3339_RE.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

const entries: FeedEntry[] = [];

for (const { item, anchor } of opportunityRecords) {
  if (item.feedPublication !== "published") continue;
  if (item.sample === true || item.status === "sample") continue;
  if (item.feedPublishedAt === undefined) {
    throw new Error(
      `[opportunity-feed] "${item.id}" đã feedPublication nhưng thiếu feedPublishedAt.`,
    );
  }
  const publishedAt = parsePublishedAt(item.feedPublishedAt);
  if (publishedAt === null) {
    throw new Error(
      `[opportunity-feed] "${item.id}" có feedPublishedAt không phải RFC3339 hợp lệ.`,
    );
  }
  entries.push({
    id: item.id,
    title: item.title,
    description: item.description,
    path: `/opportunity-hub#${anchor}`,
    publishedAt,
  });
}

/** Mới nhất trước, tối đa 10 item, cùng thời điểm thì id tăng dần. */
export function getFeedEntries(): FeedEntry[] {
  return selectLatestFeedEntries(entries);
}
