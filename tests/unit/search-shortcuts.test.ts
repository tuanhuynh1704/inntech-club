import test from "node:test";
import assert from "node:assert/strict";

import {
  isDialogEscape,
  isEditableTarget,
  searchShortcutFor,
} from "../../src/lib/search/shortcuts";

const body = { tagName: "BODY" };
const div = { tagName: "DIV" };
const input = { tagName: "INPUT" };
const textarea = { tagName: "TEXTAREA" };
const select = { tagName: "SELECT" };
const contentEditable = { tagName: "DIV", isContentEditable: true };

test("isEditableTarget nhận input/textarea/select/contenteditable", () => {
  assert.equal(isEditableTarget(input), true);
  assert.equal(isEditableTarget(textarea), true);
  assert.equal(isEditableTarget(select), true);
  assert.equal(isEditableTarget(contentEditable), true);
  assert.equal(isEditableTarget(body), false);
  assert.equal(isEditableTarget(div), false);
  assert.equal(isEditableTarget(null), false);
  assert.equal(isEditableTarget(undefined), false);
  assert.equal(isEditableTarget("input"), false);
});

test("Ctrl/Cmd+K mở khi focus ngoài vùng nhập liệu", () => {
  assert.equal(
    searchShortcutFor({ key: "k", ctrlKey: true, target: body }),
    "open",
  );
  assert.equal(
    searchShortcutFor({ key: "K", metaKey: true, target: div }),
    "open",
  );
  assert.equal(
    searchShortcutFor({ key: "k", ctrlKey: true }),
    "open",
  );
});

test("Ctrl/Cmd+K không mở khi đang ở input/textarea/contenteditable", () => {
  for (const target of [input, textarea, select, contentEditable]) {
    assert.equal(
      searchShortcutFor({ key: "k", ctrlKey: true, target }),
      null,
      `ctrl+k phải bỏ qua ${String(target.tagName)}`,
    );
    assert.equal(
      searchShortcutFor({ key: "K", metaKey: true, target }),
      null,
      `cmd+k phải bỏ qua ${String(target.tagName)}`,
    );
  }
});

test('"/" giữ nguyên hành vi cũ', () => {
  assert.equal(searchShortcutFor({ key: "/", target: body }), "open");
  assert.equal(searchShortcutFor({ key: "/", target: input }), null);
  assert.equal(searchShortcutFor({ key: "/", target: contentEditable }), null);
  assert.equal(
    searchShortcutFor({ key: "/", altKey: true, target: body }),
    null,
  );
  assert.equal(
    searchShortcutFor({ key: "/", ctrlKey: true, target: body }),
    null,
  );
});

test("bỏ qua sự kiện đã preventDefault, đang composing hoặc keyCode 229", () => {
  assert.equal(
    searchShortcutFor({ key: "k", ctrlKey: true, defaultPrevented: true }),
    null,
  );
  assert.equal(
    searchShortcutFor({ key: "k", ctrlKey: true, isComposing: true }),
    null,
  );
  assert.equal(
    searchShortcutFor({ key: "k", ctrlKey: true, keyCode: 229 }),
    null,
  );
  assert.equal(searchShortcutFor({ key: "x", target: body }), null);
});

test("isDialogEscape chỉ nhận Escape chưa bị preventDefault và không IME", () => {
  assert.equal(isDialogEscape({ key: "Escape" }), true);
  /* Escape đã bị handler khác preventDefault → không đóng dialog. */
  assert.equal(
    isDialogEscape({ key: "Escape", defaultPrevented: true }),
    false,
  );
  assert.equal(isDialogEscape({ key: "Escape", isComposing: true }), false);
  assert.equal(isDialogEscape({ key: "Escape", keyCode: 229 }), false);
  assert.equal(isDialogEscape({ key: "Enter" }), false);
  assert.equal(isDialogEscape({ key: "Esc" }), false);
});
