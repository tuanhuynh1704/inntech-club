import test from "node:test";
import assert from "node:assert/strict";

import { projects } from "../../src/data/project-hub";
import {
  PROJECT_SLUG_MAX_LENGTH,
  PROJECT_SLUG_PATTERN,
  getProjectPublication,
  getProjectPublicationBySlug,
  getProjectSlugs,
  getPublishedProjectSummaries,
  isPublishedSlug,
} from "../../src/data/project-publication";

test("mỗi dự án có đúng một slug kebab hợp lệ, không trùng", () => {
  const slugs = getProjectSlugs();
  assert.equal(slugs.length, projects.length);
  assert.equal(new Set(slugs).size, slugs.length);

  for (const slug of slugs) {
    assert.match(slug, PROJECT_SLUG_PATTERN);
    assert.ok(slug.length <= PROJECT_SLUG_MAX_LENGTH);
    assert.equal(slug, slug.toLowerCase());
  }
});

test("toàn bộ dự án đang là draft, chưa public", () => {
  assert.deepEqual(getPublishedProjectSummaries(), []);
  for (const project of projects) {
    const record = getProjectPublication(project.id);
    assert.ok(record);
    assert.equal(record.publication, "draft");
    assert.equal(record.publishedAt, undefined);
    assert.equal(isPublishedSlug(record.slug), false);
  }
});

test("tra cứu publication theo id và slug khớp nhau", () => {
  const record = getProjectPublication("eaagri");
  assert.ok(record);
  assert.equal(record?.slug, "eaagri");
  assert.equal(getProjectPublicationBySlug("eaagri")?.id, "eaagri");
  assert.equal(getProjectPublication("khong-co"), undefined);
  assert.equal(getProjectPublicationBySlug("khong-co"), undefined);
  assert.equal(isPublishedSlug("khong-co"), false);
});

test("pattern slug từ chối chữ hoa, khoảng trắng và gạch sai vị trí", () => {
  assert.equal(PROJECT_SLUG_PATTERN.test("sports-connect"), true);
  assert.equal(PROJECT_SLUG_PATTERN.test("dia-plus"), true);
  assert.equal(PROJECT_SLUG_PATTERN.test("Sports-Connect"), false);
  assert.equal(PROJECT_SLUG_PATTERN.test("sports--connect"), false);
  assert.equal(PROJECT_SLUG_PATTERN.test("-sports"), false);
  assert.equal(PROJECT_SLUG_PATTERN.test("sports-"), false);
  assert.equal(PROJECT_SLUG_PATTERN.test("sports connect"), false);
  assert.equal(PROJECT_SLUG_PATTERN.test(""), false);
});
