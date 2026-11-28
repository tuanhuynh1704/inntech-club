import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeVietnamese,
  tokenizeVietnamese,
} from "../../src/lib/search/normalize";

test("normalizeVietnamese bỏ dấu, hạ chữ và gộp khoảng trắng", () => {
  assert.equal(normalizeVietnamese("  Lập   Trình  "), "lap trinh");
  assert.equal(normalizeVietnamese("ĐỒ ÁN TỐT NGHIỆP"), "do an tot nghiep");
  assert.equal(normalizeVietnamese("Học bổng\tSinh viên"), "hoc bong sinh vien");
});

test("normalizeVietnamese giữ nguyên chuỗi đã chuẩn hoá", () => {
  assert.equal(normalizeVietnamese("ai tool"), "ai tool");
  assert.equal(normalizeVietnamese(""), "");
});

test("tokenizeVietnamese tách token theo khoảng trắng và bỏ rỗng", () => {
  assert.deepEqual(tokenizeVietnamese("  Lập trình   web "), ["lap", "trinh", "web"]);
  assert.deepEqual(tokenizeVietnamese(""), []);
  assert.deepEqual(tokenizeVietnamese("Đồ án"), ["do", "an"]);
});
