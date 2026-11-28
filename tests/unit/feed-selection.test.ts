import test from "node:test";
import assert from "node:assert/strict";

import {
  FEED_MAX_ITEMS,
  selectLatestFeedEntries,
} from "../../src/lib/feed/feed-selection";

type Entry = { id: string; publishedAt: number };

const make = (count: number, startDay = 1): Entry[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `item-${String(index + 1).padStart(2, "0")}`,
    publishedAt: Date.UTC(2026, 10, startDay + index),
  }));

test("feed rỗng trả mảng rỗng", () => {
  assert.deepEqual(selectLatestFeedEntries([]), []);
});

test("feed 1 item giữ nguyên item", () => {
  const [only] = make(1);
  assert.deepEqual(selectLatestFeedEntries([only]), [only]);
});

test("feed 11 item chỉ giữ 10 item mới nhất", () => {
  const entries = make(11);
  const selected = selectLatestFeedEntries(entries);
  assert.equal(FEED_MAX_ITEMS, 10);
  assert.equal(selected.length, 10);
  assert.deepEqual(
    selected.map((entry) => entry.id),
    make(11)
      .reverse()
      .slice(0, 10)
      .map((entry) => entry.id),
  );
});

test("feed 12 item vẫn cap 10 và đúng thứ tự newest-first", () => {
  const selected = selectLatestFeedEntries(make(12));
  assert.equal(selected.length, 10);
  for (let index = 1; index < selected.length; index += 1) {
    assert.ok(selected[index - 1].publishedAt > selected[index].publishedAt);
  }
  assert.equal(selected[0].id, "item-12");
  assert.equal(selected[9].id, "item-03");
});

test("cùng thời điểm thì id tăng dần (ordering ổn định)", () => {
  const entries = [
    { id: "b", publishedAt: 100 },
    { id: "a", publishedAt: 100 },
    { id: "c", publishedAt: 200 },
  ];
  assert.deepEqual(
    selectLatestFeedEntries(entries).map((entry) => entry.id),
    ["c", "a", "b"],
  );
});

test("không mutate mảng đầu vào", () => {
  const entries = make(3);
  const snapshot = entries.map((entry) => entry.id);
  selectLatestFeedEntries(entries);
  assert.deepEqual(
    entries.map((entry) => entry.id),
    snapshot,
  );
});

test("limit tùy chỉnh và limit âm trả rỗng", () => {
  assert.equal(selectLatestFeedEntries(make(5), 2).length, 2);
  assert.equal(selectLatestFeedEntries(make(5), 0).length, 0);
  assert.equal(selectLatestFeedEntries(make(5), -3).length, 0);
});
