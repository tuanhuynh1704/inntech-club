import test from "node:test";
import assert from "node:assert/strict";

import {
  savedKeyCandidates,
  savedKeyForSearchId,
} from "../../src/lib/search/search-entry-map";

test("prefix không hỗ trợ Lưu trả null", () => {
  assert.equal(savedKeyCandidates("hub-project-hub"), null);
  assert.equal(savedKeyCandidates("award-aiia2026"), null);
  assert.equal(savedKeyCandidates("team-core"), null);
  assert.equal(savedKeyCandidates("role-mentor"), null);
});

test("sinh ứng viên khóa lưu: id rút gọn và id đầy đủ", () => {
  assert.deepEqual(savedKeyCandidates("ai-tool-chatgpt"), {
    kind: "ai-tool",
    keys: ["ai-tool:chatgpt", "ai-tool:ai-tool-chatgpt"],
  });
  assert.deepEqual(savedKeyCandidates("cv-canva"), {
    kind: "cv-template",
    keys: ["cv-template:canva", "cv-template:cv-canva"],
  });
  assert.deepEqual(savedKeyCandidates("showcase-eaagri"), {
    kind: "product",
    keys: ["product:eaagri", "product:showcase-eaagri"],
  });
});

test("chỉ nhận ứng viên đầu tiên tồn tại trong registry", () => {
  const existing = new Set(["cv-template:cv-canva"]);
  assert.equal(
    savedKeyForSearchId("cv-canva", (key) => existing.has(key)),
    "cv-template:cv-canva",
  );
  assert.equal(
    savedKeyForSearchId("cv-canva", (key) => key === "cv-template:canva"),
    "cv-template:canva",
  );
});

test("bước quy trình không bị map nhầm sang kind tương ứng", () => {
  assert.deepEqual(savedKeyCandidates("mentor-step-mot")?.keys, [
    "mentor:step-mot",
    "mentor:mentor-step-mot",
  ]);
  /* Registry thật không có mentor:step-mot → không hiện nút Lưu. */
  assert.equal(savedKeyForSearchId("mentor-step-mot"), null);
});

test("identity mapping với registry thật (kind:id như hub card)", () => {
  assert.equal(savedKeyForSearchId("ai-tool-chatgpt"), "ai-tool:chatgpt");
  assert.equal(savedKeyForSearchId("document-mdn-web-docs"), "document:mdn-web-docs");
  assert.equal(savedKeyForSearchId("cv-canva"), "cv-template:cv-canva");
  assert.equal(
    savedKeyForSearchId("cv-portfolio-figma"),
    "cv-template:portfolio-figma",
  );
  assert.equal(savedKeyForSearchId("showcase-eaagri"), "product:eaagri");
  assert.equal(
    savedKeyForSearchId("product-student-quan-ly-hoc-tap"),
    "product:student-quan-ly-hoc-tap",
  );
  assert.equal(
    savedKeyForSearchId("prompt-prompt-tom-tat-cv"),
    "prompt:prompt-tom-tat-cv",
  );
  assert.equal(
    savedKeyForSearchId("template-template-project-brief"),
    "template:template-project-brief",
  );
});

test("mục không có trong registry trả null (không hiện nút Lưu)", () => {
  assert.equal(savedKeyForSearchId("hub-project-hub"), null);
  assert.equal(savedKeyForSearchId("mentor-step-mot"), null);
  assert.equal(savedKeyForSearchId("role-mentor"), null);
});
