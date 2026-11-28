/**
 * Luật chọn item cho RSS feed (thuần, testable).
 *
 * RSS chỉ giữ 10 item mới nhất; cùng thời điểm thì id tăng dần để ordering
 * ổn định giữa các lần build. Cap nằm DUY NHẤT ở đây — route và mọi consumer
 * khác dùng chung `getFeedEntries()` sẽ tự nhận đúng giới hạn.
 */

export const FEED_MAX_ITEMS = 10;

export type SortableFeedEntry = {
  id: string;
  publishedAt: number;
};

export function selectLatestFeedEntries<T extends SortableFeedEntry>(
  entries: readonly T[],
  limit: number = FEED_MAX_ITEMS,
): T[] {
  const capped = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  return [...entries]
    .sort(
      (a, b) => b.publishedAt - a.publishedAt || a.id.localeCompare(b.id),
    )
    .slice(0, capped);
}
