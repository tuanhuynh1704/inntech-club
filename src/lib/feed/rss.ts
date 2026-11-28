/**
 * Bộ serialize RSS 2.0 thuần, không phụ thuộc `next/*`.
 * Nội dung item là plain text: escape XML và bỏ ký tự điều khiển.
 */
export type RssItemInput = {
  title: string;
  link: string;
  /** ms UTC; xuất theo RFC 822 (GMT). */
  pubDate: number;
  guid: string;
  description: string;
};

export type RssChannelInput = {
  title: string;
  link: string;
  description: string;
  language: string;
  items: RssItemInput[];
  /** ms UTC; có thể bỏ để không công bố lastBuildDate giả. */
  lastBuildDate?: number;
};

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function plainText(value: string): string {
  return escapeXml(value.replace(/\s+/g, " ").trim());
}

export function buildRssFeed(channel: RssChannelInput): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    "  <channel>",
    `    <title>${plainText(channel.title)}</title>`,
    `    <link>${escapeXml(channel.link)}</link>`,
    `    <description>${plainText(channel.description)}</description>`,
    `    <language>${escapeXml(channel.language)}</language>`,
  ];

  if (channel.lastBuildDate !== undefined) {
    lines.push(
      `    <lastBuildDate>${new Date(channel.lastBuildDate).toUTCString()}</lastBuildDate>`,
    );
  }

  for (const item of channel.items) {
    lines.push(
      "    <item>",
      `      <title>${plainText(item.title)}</title>`,
      `      <link>${escapeXml(item.link)}</link>`,
      `      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>`,
      `      <pubDate>${new Date(item.pubDate).toUTCString()}</pubDate>`,
      `      <description>${plainText(item.description)}</description>`,
      "    </item>",
    );
  }

  lines.push("  </channel>", "</rss>", "");

  return lines.join("\n");
}
