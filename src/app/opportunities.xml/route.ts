import { connection } from "next/server";

import { getFeedEntries } from "@/lib/feed/opportunity-feed";
import { buildRssFeed } from "@/lib/feed/rss";
import { absoluteUrl } from "@/lib/site";

export async function GET(): Promise<Response> {
  /* Feed luôn phản ánh dữ liệu hiện tại; không cache tĩnh lúc build. */
  await connection();

  const body = buildRssFeed({
    title: "INNTECH CLUB — Cơ hội",
    link: absoluteUrl("/opportunity-hub"),
    description:
      "Sự kiện, cuộc thi, hackathon, học bổng và việc làm do INNTECH CLUB công bố.",
    language: "vi-VN",
    items: getFeedEntries().map((entry) => ({
      title: entry.title,
      link: absoluteUrl(entry.path),
      pubDate: entry.publishedAt,
      guid: `opportunity:${entry.id}`,
      description: entry.description,
    })),
  });

  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
