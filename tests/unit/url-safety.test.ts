import test from "node:test";
import assert from "node:assert/strict";

import { resolveSafeHref } from "../../src/lib/url-safety";

test("cho phép path nội bộ bắt đầu bằng /", () => {
  assert.deepEqual(resolveSafeHref("/student-hub"), {
    href: "/student-hub",
    external: false,
  });
  assert.deepEqual(resolveSafeHref("/learning-hub#paths"), {
    href: "/learning-hub#paths",
    external: false,
  });
});

test("cho phép http/https/mailto/tel và đánh dấu external", () => {
  assert.deepEqual(resolveSafeHref("https://drive.google.com/file/d/abc"), {
    href: "https://drive.google.com/file/d/abc",
    external: true,
  });
  assert.deepEqual(resolveSafeHref("http://example.com"), {
    href: "http://example.com",
    external: true,
  });
  assert.deepEqual(resolveSafeHref("mailto:inntechclub@gmail.com"), {
    href: "mailto:inntechclub@gmail.com",
    external: false,
  });
  assert.deepEqual(resolveSafeHref("tel:+84900000000"), {
    href: "tel:+84900000000",
    external: false,
  });
});

test("chặn scheme nguy hiểm và URL có credential", () => {
  assert.equal(resolveSafeHref("javascript:alert(1)"), null);
  assert.equal(resolveSafeHref("data:text/html,<h1>x</h1>"), null);
  assert.equal(resolveSafeHref("ftp://example.com/file"), null);
  assert.equal(resolveSafeHref("https://user:pass@example.com"), null);
  assert.equal(resolveSafeHref("https://user@example.com"), null);
});

test("chặn protocol-relative, backslash và control character", () => {
  assert.equal(resolveSafeHref("//evil.example.com"), null);
  assert.equal(resolveSafeHref("/\\evil.example.com"), null);
  assert.equal(resolveSafeHref("/student\nhub"), null);
  assert.equal(resolveSafeHref("/student-hub\u0000"), null);
});

test("từ chối giá trị rỗng, tương đối hoặc rác", () => {
  assert.equal(resolveSafeHref(""), null);
  assert.equal(resolveSafeHref("   "), null);
  assert.equal(resolveSafeHref(null), null);
  assert.equal(resolveSafeHref(undefined), null);
  assert.equal(resolveSafeHref("student-hub"), null);
  assert.equal(resolveSafeHref("https://"), null);
});
