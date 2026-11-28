import test from "node:test";
import assert from "node:assert/strict";

import {
  isDriveSavedKey,
  isValidSavedKey,
  makeSavedKey,
  splitSavedKey,
} from "../../src/lib/saved/identity";

test("splitSavedKey tách đúng kind:id", () => {
  assert.deepEqual(splitSavedKey("ai-tool:chatgpt"), { kind: "ai-tool", id: "chatgpt" });
  assert.deepEqual(splitSavedKey("drive:1AbC_d-EF"), { kind: "drive", id: "1AbC_d-EF" });
});

test("splitSavedKey từ chối key sai shape hoặc kind lạ", () => {
  assert.equal(splitSavedKey(""), null);
  assert.equal(splitSavedKey("ai-tool"), null);
  assert.equal(splitSavedKey(":chatgpt"), null);
  assert.equal(splitSavedKey("ai-tool:"), null);
  assert.equal(splitSavedKey("unknown-kind:x"), null);
  /* splitSavedKey chỉ kiểm tra shape/kind; tổng key tối đa 208 ký tự. */
  assert.notEqual(splitSavedKey(`ai-tool:${"a".repeat(90)}`), null);
  assert.notEqual(splitSavedKey(`ai-tool:${"a".repeat(200)}`), null);
  assert.equal(splitSavedKey(`drive:${"a".repeat(203)}`), null);
});

test("isValidSavedKey chuẩn hoá id thường cho kind không phải drive", () => {
  assert.equal(isValidSavedKey("ai-tool:chatgpt"), true);
  assert.equal(isValidSavedKey("cv-template:cv-fresher-2025"), true);
  assert.equal(isValidSavedKey("study-tool:Notion"), false);
  assert.equal(isValidSavedKey("study-tool:-notion"), false);
  assert.equal(isValidSavedKey("study-tool:co dau"), false);
  assert.equal(isValidSavedKey(`study-tool:${"a".repeat(80)}`), true);
  assert.equal(isValidSavedKey(`study-tool:${"a".repeat(81)}`), false);
  /* ID non-Drive tối đa 80 ký tự; key tổng tối đa 208. */
  assert.equal(isValidSavedKey(`study-tool:${"a".repeat(90)}`), false);
});

test("drive key giữ nguyên hoa thường và round-trip qua makeSavedKey", () => {
  const key = "drive:AbC_9-xY";
  assert.equal(isValidSavedKey(key), true);
  assert.deepEqual(splitSavedKey(key), { kind: "drive", id: "AbC_9-xY" });
  assert.equal(makeSavedKey("drive", "AbC_9-xY"), key);
  assert.notEqual(makeSavedKey("drive", "AbC_9-xY"), "drive:abc_9-xy");
});

test("drive id dài 150 ký tự vẫn hợp lệ", () => {
  const id = `1${"A".repeat(149)}`;
  assert.equal(id.length, 150);
  assert.equal(isValidSavedKey(`drive:${id}`), true);
  assert.equal(splitSavedKey(`drive:${id}`)?.id, id);
});

test("key dài hơn 208 ký tự bị từ chối", () => {
  assert.equal(isValidSavedKey(`drive:${"a".repeat(203)}`), false);
  assert.equal(splitSavedKey(`drive:${"a".repeat(203)}`), null);
});

test("drive id phân biệt hoa thường, 1–200 ký tự [A-Za-z0-9_-]", () => {
  assert.equal(isValidSavedKey("drive:1AbCdEfGhIjK"), true);
  assert.equal(isValidSavedKey("drive:1AbCdEf-Gh_IjK"), true);
  assert.equal(isValidSavedKey("drive:"), false);
  assert.equal(isValidSavedKey("drive:a/b"), false);
  assert.equal(isValidSavedKey("drive:a:b"), false);
  assert.equal(isValidSavedKey("drive:a.b"), false);
  assert.equal(isValidSavedKey("drive:a b"), false);
  assert.equal(isValidSavedKey("drive:a\u0000b"), false);
  assert.equal(isValidSavedKey(`drive:${"a".repeat(33)}`), true);
  assert.equal(isValidSavedKey(`drive:${"a".repeat(44)}`), true);
  assert.equal(isValidSavedKey(`drive:${"a".repeat(200)}`), true);
  assert.equal(isValidSavedKey(`drive:${"a".repeat(201)}`), false);
});

test("makeSavedKey trả null thay vì ghi key rác", () => {
  assert.equal(makeSavedKey("ai-tool", "chatgpt"), "ai-tool:chatgpt");
  assert.equal(makeSavedKey("ai-tool", "ChatGPT"), null);
});

test("isDriveSavedKey nhận diện đúng", () => {
  assert.equal(isDriveSavedKey("drive:abc"), true);
  assert.equal(isDriveSavedKey("document:abc"), false);
  assert.equal(isDriveSavedKey("rac"), false);
});
