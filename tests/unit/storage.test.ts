import test from "node:test";
import assert from "node:assert/strict";

import {
  SAVED_MAX_BYTES,
  SAVED_STORAGE_KEY,
  parseSavedRaw,
  resetSaved,
  removeSavedItem,
  saveItem,
  serializeSaved,
} from "../../src/lib/saved/storage";

const NOW = 1_700_000_000_000;

function validItem(k: string, t: number) {
  return { k, t };
}

test("parseSavedRaw: null hoặc rỗng là snapshot ok rỗng", () => {
  assert.deepEqual(parseSavedRaw(null, NOW), { items: [], status: "ok" });
  assert.deepEqual(parseSavedRaw("   ", NOW), { items: [], status: "ok" });
});

test("parseSavedRaw: JSON hỏng hoặc sai shape là corrupt", () => {
  assert.deepEqual(parseSavedRaw("{khong-phai-json", NOW), { items: [], status: "corrupt" });
  assert.deepEqual(parseSavedRaw("null", NOW), { items: [], status: "corrupt" });
  assert.deepEqual(parseSavedRaw(JSON.stringify({ v: 2, items: [] }), NOW), { items: [], status: "corrupt" });
  assert.deepEqual(parseSavedRaw(JSON.stringify({ v: 1 }), NOW), { items: [], status: "corrupt" });
});

test("parseSavedRaw: giữ item hợp lệ, bỏ item sai và dedupe mới nhất thắng", () => {
  const raw = JSON.stringify({
    v: 1,
    items: [
      validItem("ai-tool:chatgpt", NOW - 5000),
      validItem("ai-tool:chatgpt", NOW - 1000),
      validItem("ai-tool:UPPER", NOW - 1000),
      validItem("khong-kind:x", NOW - 1000),
      { k: "ai-tool:no-time" },
      { t: NOW },
      validItem("project:website-clb", NOW - 2000),
    ],
  });

  const snapshot = parseSavedRaw(raw, NOW);
  assert.equal(snapshot.status, "ok");
  assert.deepEqual(
    snapshot.items.map((item) => item.k),
    ["ai-tool:chatgpt", "project:website-clb"],
  );
  assert.equal(snapshot.items[0].t, NOW - 1000);
});

test("parseSavedRaw: loại timestamp trong tương lai quá 5 phút hoặc không hữu hạn", () => {
  const raw = JSON.stringify({
    v: 1,
    items: [
      validItem("ai-tool:tuong-lai-xa", NOW + 6 * 60 * 1000),
      validItem("ai-tool:tuong-lai-gan", NOW + 60 * 1000),
      validItem("ai-tool:am", -1),
    ],
  });

  const snapshot = parseSavedRaw(raw, NOW);
  assert.deepEqual(snapshot.items.map((item) => item.k), ["ai-tool:tuong-lai-gan"]);
});

test("parseSavedRaw: quá 100 item thì cắt còn 100", () => {
  const items = Array.from({ length: 120 }, (_, index) =>
    validItem(`document:doc-${String(index).padStart(3, "0")}`, NOW - index),
  );
  const snapshot = parseSavedRaw(JSON.stringify({ v: 1, items }), NOW);
  assert.equal(snapshot.status, "ok");
  assert.equal(snapshot.items.length, 100);
});

test("parseSavedRaw: raw > 64 KiB là corrupt và không salvage item", () => {
  const items = [validItem("ai-tool:chatgpt", NOW - 1000)];
  const raw = JSON.stringify({ v: 1, items, padding: "x".repeat(SAVED_MAX_BYTES) });
  assert.ok(raw.length > SAVED_MAX_BYTES);

  const snapshot = parseSavedRaw(raw, NOW);
  assert.equal(snapshot.status, "corrupt");
  assert.deepEqual(snapshot.items, []);
});

test("parseSavedRaw: JSON hợp lệ salvage record tốt, bỏ record hỏng", () => {
  const raw = JSON.stringify({
    v: 1,
    items: [
      validItem("drive:1AbC_d-EF", NOW - 1000),
      validItem("drive:bad.id", NOW - 2000),
      { k: 42, t: NOW },
      validItem("ai-tool:chatgpt", NOW - 3000),
    ],
  });

  const snapshot = parseSavedRaw(raw, NOW);
  assert.equal(snapshot.status, "ok");
  assert.deepEqual(
    snapshot.items.map((item) => item.k),
    ["drive:1AbC_d-EF", "ai-tool:chatgpt"],
  );
});

test("parseSavedRaw: drive key giữ nguyên case, kể cả id 150 ký tự", () => {
  const longId = `1${"A".repeat(149)}`;
  const raw = JSON.stringify({
    v: 1,
    items: [
      validItem("drive:AbC_9-xY", NOW - 1000),
      validItem(`drive:${longId}`, NOW - 2000),
      validItem("drive:abc_9-xy", NOW - 3000),
    ],
  });

  const snapshot = parseSavedRaw(raw, NOW);
  assert.equal(snapshot.status, "ok");
  assert.deepEqual(
    snapshot.items.map((item) => item.k),
    ["drive:AbC_9-xY", `drive:${longId}`, "drive:abc_9-xy"],
  );
});

test("serializeSaved chỉ ghi v/items và cắt 100", () => {
  const items = Array.from({ length: 105 }, (_, index) => validItem(`document:doc-${index}`, NOW - index));
  const parsed = JSON.parse(serializeSaved(items));
  assert.deepEqual(Object.keys(parsed).sort(), ["items", "v"]);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.items.length, 100);
  assert.deepEqual(Object.keys(parsed.items[0]).sort(), ["k", "t"]);
});

/* ------------------------------------------------------- localStorage flow */

class FakeStorage {
  map = new Map<string, string>();
  failWrites = false;

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("QuotaExceededError");
    this.map.set(key, String(value));
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const storage = new FakeStorage();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: storage,
  addEventListener() {},
};

test("saveItem / removeSavedItem / resetSaved ghi đúng key và shape", () => {
  storage.map.clear();
  assert.deepEqual(saveItem("khong-hop-le"), { ok: false, status: "error" });
  assert.equal(storage.getItem(SAVED_STORAGE_KEY), null);

  assert.deepEqual(saveItem("ai-tool:chatgpt"), { ok: true, status: "ok" });
  const stored = JSON.parse(storage.getItem(SAVED_STORAGE_KEY)!);
  assert.equal(stored.v, 1);
  assert.equal(stored.items.length, 1);
  assert.equal(stored.items[0].k, "ai-tool:chatgpt");

  assert.deepEqual(removeSavedItem("ai-tool:chatgpt"), { ok: true, status: "ok" });
  assert.deepEqual(JSON.parse(storage.getItem(SAVED_STORAGE_KEY)!).items, []);

  assert.deepEqual(resetSaved(), { ok: true, status: "ok" });
  assert.equal(storage.getItem(SAVED_STORAGE_KEY), null);
});

test("saveItem chặn khi raw đang corrupt và không ghi đè", () => {
  storage.map.clear();
  storage.setItem(SAVED_STORAGE_KEY, "hong-json");
  assert.deepEqual(saveItem("ai-tool:chatgpt"), { ok: false, status: "corrupt" });
  assert.equal(storage.getItem(SAVED_STORAGE_KEY), "hong-json");

  assert.deepEqual(resetSaved(), { ok: true, status: "ok" });
  assert.deepEqual(saveItem("ai-tool:chatgpt"), { ok: true, status: "ok" });
});

test("saveItem trả limit_reached khi đủ 100 item", () => {
  storage.map.clear();
  const items = Array.from({ length: 100 }, (_, index) =>
    validItem(`document:doc-${String(index).padStart(3, "0")}`, NOW - index),
  );
  storage.setItem(SAVED_STORAGE_KEY, JSON.stringify({ v: 1, items }));

  assert.deepEqual(saveItem("ai-tool:chatgpt"), { ok: false, status: "limit_reached" });
  assert.equal(JSON.parse(storage.getItem(SAVED_STORAGE_KEY)!).items.length, 100);
});

test("saveItem trả error khi localStorage từ chối ghi", () => {
  storage.map.clear();
  storage.setItem(SAVED_STORAGE_KEY, serializeSaved([validItem("ai-tool:chatgpt", NOW - 1000)]));
  storage.failWrites = true;
  try {
    assert.deepEqual(saveItem("project:website-clb"), { ok: false, status: "error" });
  } finally {
    storage.failWrites = false;
  }
  assert.equal(JSON.parse(storage.getItem(SAVED_STORAGE_KEY)!).items.length, 1);
});
