import test from "node:test";
import assert from "node:assert/strict";

import { buildRssFeed } from "../../src/lib/feed/rss";

const baseChannel = {
  title: "INNTECH CLUB — Cơ hội",
  link: "https://club.example/opportunity-hub",
  description: "Sự kiện, cuộc thi, học bổng.",
  language: "vi-VN",
};

test("kênh rỗng vẫn là RSS 2.0 hợp lệ", () => {
  const xml = buildRssFeed({ ...baseChannel, items: [] });
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">'));
  assert.ok(xml.includes("<language>vi-VN</language>"));
  assert.ok(xml.includes("<title>INNTECH CLUB — Cơ hội</title>"));
  assert.equal(xml.includes("<item>"), false);
  assert.ok(xml.endsWith("</rss>\n"));
});

test("item có guid không phải permalink, pubDate RFC 822 GMT", () => {
  const xml = buildRssFeed({
    ...baseChannel,
    items: [
      {
        title: "University Meetup #1",
        link: "https://club.example/opportunity-hub#su-kien",
        pubDate: Date.UTC(2026, 10, 1, 3, 4, 5),
        guid: "opportunity:event-1",
        description: "Một chương trình.",
      },
    ],
  });
  assert.ok(xml.includes('<guid isPermaLink="false">opportunity:event-1</guid>'));
  assert.ok(xml.includes("<pubDate>Sun, 01 Nov 2026 03:04:05 GMT</pubDate>"));
  assert.ok(
    xml.includes(
      "<link>https://club.example/opportunity-hub#su-kien</link>",
    ),
  );
});

test("escape XML &<>\"' và bỏ ký tự điều khiển", () => {
  const xml = buildRssFeed({
    ...baseChannel,
    title: 'A & B <C> "D" \'E\'',
    items: [
      {
        title: "Tiêu đề & <tag>",
        link: "https://club.example/a?x=1&y=2",
        pubDate: Date.UTC(2026, 0, 2),
        guid: "opportunity:x&y",
        description: "Mô tả\u0000\u0007 có ký tự điều khiển",
      },
    ],
  });
  assert.ok(xml.includes("<title>A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;</title>"));
  assert.ok(xml.includes("<title>Tiêu đề &amp; &lt;tag&gt;</title>"));
  assert.ok(xml.includes("<link>https://club.example/a?x=1&amp;y=2</link>"));
  assert.ok(xml.includes("opportunity:x&amp;y"));
  assert.ok(xml.includes("<description>Mô tả có ký tự điều khiển</description>"));
});
