import test from "node:test";
import assert from "node:assert/strict";

import type { SearchEntry } from "../../src/data/types";
import { searchCorpus } from "../../src/lib/search/engine";

function entry(overrides: Partial<SearchEntry> & Pick<SearchEntry, "id" | "title" | "hub" | "href">): SearchEntry {
  return {
    description: overrides.description ?? "",
    kind: overrides.kind ?? "Document",
    keywords: overrides.keywords ?? [],
    ...overrides,
  };
}

const hubEntry = (hub: string, href: string): SearchEntry =>
  entry({ id: `hub-${hub}`, title: hub, hub, href, kind: "Hub" });

test("query rỗng trả tối đa 4 gợi ý hub", () => {
  const entries = [
    hubEntry("Student Hub", "/student-hub"),
    hubEntry("Learning Hub", "/learning-hub"),
    hubEntry("Opportunity Hub", "/opportunity-hub"),
    hubEntry("Project Hub", "/project-hub"),
    hubEntry("Mentor Hub", "/mentor-hub"),
    entry({ id: "doc-1", title: "Slide React", hub: "Learning Hub", href: "/learning-hub#slides" }),
  ];

  const result = searchCorpus(entries, "   ");
  assert.equal(result.suggestions, true);
  assert.equal(result.total, 4);
  assert.deepEqual(
    result.groups.map((group) => group.hub),
    ["Student Hub", "Learning Hub", "Opportunity Hub", "Project Hub"],
  );
});

test("tìm không dấu khớp tiêu đề có dấu (AND theo token)", () => {
  const entries = [
    hubEntry("Learning Hub", "/learning-hub"),
    entry({
      id: "path-1",
      title: "Lộ trình học Machine Learning",
      description: "Từ cơ bản tới nâng cao",
      keywords: ["ml", "ai"],
      hub: "Learning Hub",
      href: "/learning-hub#paths",
    }),
    entry({
      id: "doc-2",
      title: "Slide Python",
      description: "Machine learning cơ bản",
      hub: "Learning Hub",
      href: "/learning-hub#slides",
    }),
    entry({
      id: "doc-3",
      title: "Slide Python nâng cao",
      hub: "Learning Hub",
      href: "/learning-hub#slides",
    }),
  ];

  const result = searchCorpus(entries, "lo trinh hoc");
  assert.equal(result.suggestions, false);
  assert.equal(result.total, 1);
  assert.equal(result.groups[0].hits[0].entry.id, "path-1");

  const ml = searchCorpus(entries, "machine learning");
  assert.equal(ml.total, 2);
  const ids = ml.groups.flatMap((group) => group.hits.map((hit) => hit.entry.id));
  assert.deepEqual(ids, ["path-1", "doc-2"]);
});

test("thứ hạng: exact > prefix > includes > chỉ mô tả/keyword", () => {
  const entries = [
    hubEntry("Student Hub", "/student-hub"),
    entry({ id: "desc", title: "Cẩm nang", description: "react", hub: "Student Hub", href: "/student-hub" }),
    entry({ id: "kw", title: "Bộ công cụ", keywords: ["react"], hub: "Student Hub", href: "/student-hub" }),
    entry({ id: "inc", title: "Lộ trình React nâng cao", hub: "Student Hub", href: "/student-hub" }),
    entry({ id: "pre", title: "React cơ bản", hub: "Student Hub", href: "/student-hub" }),
    entry({ id: "exact", title: "React", hub: "Student Hub", href: "/student-hub" }),
  ];

  const result = searchCorpus(entries, "react");
  const ids = result.groups.flatMap((group) => group.hits.map((hit) => hit.entry.id));
  assert.deepEqual(ids, ["exact", "pre", "inc", "desc", "kw"]);
});

test("cùng điểm thì tiêu đề ngắn hơn đứng trước", () => {
  const entries = [
    hubEntry("Learning Hub", "/learning-hub"),
    entry({ id: "long", title: "React và Next.js cho người mới", hub: "Learning Hub", href: "/learning-hub" }),
    entry({ id: "short", title: "React nâng cao", hub: "Learning Hub", href: "/learning-hub" }),
  ];

  const result = searchCorpus(entries, "react");
  const ids = result.groups[0].hits.map((hit) => hit.entry.id);
  assert.deepEqual(ids, ["short", "long"]);
});

test("tối đa 5 kết quả mỗi hub và 30 tổng", () => {
  const hubs = Array.from({ length: 7 }, (_, index) => `Hub ${index}`);
  const entries: SearchEntry[] = hubs.map((hub, index) => hubEntry(hub, `/hub-${index}`));
  for (const hub of hubs) {
    for (let index = 0; index < 6; index += 1) {
      entries.push(
        entry({
          id: `${hub}-${index}`,
          title: `Tài liệu ${index}`,
          description: "chung",
          hub,
          href: `/hub-${hubs.indexOf(hub)}#doc-${index}`,
        }),
      );
    }
  }

  const result = searchCorpus(entries, "tai lieu");
  assert.equal(result.total, 30);
  assert.equal(result.groups.length, 6);
  for (const group of result.groups) {
    assert.ok(group.hits.length <= 5, "mỗi hub tối đa 5 kết quả");
  }
});

test("dedupe theo id và giữ thứ tự gốc khi hoà", () => {
  const entries = [
    hubEntry("Student Hub", "/student-hub"),
    entry({ id: "dup", title: "React A", hub: "Student Hub", href: "/student-hub" }),
    entry({ id: "dup", title: "React A (bản sao)", hub: "Student Hub", href: "/student-hub" }),
    entry({ id: "same", title: "React B", hub: "Student Hub", href: "/student-hub" }),
  ];

  const result = searchCorpus(entries, "react");
  const ids = result.groups.flatMap((group) => group.hits.map((hit) => hit.entry.id));
  assert.deepEqual(ids, ["dup", "same"]);
});

test("group href lấy từ entry kind Hub, không có thì lấy href của hit", () => {
  const entries = [
    hubEntry("Project Hub", "/project-hub"),
    entry({ id: "p1", title: "Website CLB", hub: "Project Hub", href: "/project-hub#du-an" }),
    entry({ id: "x1", title: "Xưởng in 3D", hub: "Workshop", href: "/community#workshop" }),
  ];

  const result = searchCorpus(entries, "website");
  assert.equal(result.groups[0].href, "/project-hub");

  const second = searchCorpus(entries, "xuong");
  assert.equal(second.groups[0].href, "/community#workshop");
});

test("không có kết quả trả groups rỗng", () => {
  const entries = [hubEntry("Student Hub", "/student-hub")];
  const result = searchCorpus(entries, "khong-bao-gio-khop-xyz");
  assert.equal(result.total, 0);
  assert.deepEqual(result.groups, []);
  assert.equal(result.suggestions, false);
});
