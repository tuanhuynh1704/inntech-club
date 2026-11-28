import type { SearchEntry } from "@/data/types";

import { normalizeVietnamese, tokenizeVietnamese } from "./normalize";

export type SearchHit = {
  entry: SearchEntry;
  score: number;
};

export type SearchGroup = {
  /** Tên hub hiển thị (SearchEntry.hub). */
  hub: string;
  /** Đích của hub tương ứng để CTA "Mở <Hub>". */
  href: string;
  hits: SearchHit[];
};

export type SearchResult = {
  groups: SearchGroup[];
  total: number;
  /** True khi query rỗng và kết quả là gợi ý hub. */
  suggestions: boolean;
};

const MAX_PER_GROUP = 5;
const MAX_TOTAL = 30;
const MAX_SUGGESTIONS = 4;

const TITLE_EXACT = 1000;
const TITLE_PREFIX = 800;
const TITLE_INCLUDES = 600;
const DESCRIPTION_INCLUDES = 300;
const KEYWORD_INCLUDES = 200;

function titleScore(title: string, normalizedQuery: string): number {
  if (!normalizedQuery) return 0;
  const normalizedTitle = normalizeVietnamese(title);
  if (normalizedTitle === normalizedQuery) return TITLE_EXACT;
  if (normalizedTitle.startsWith(normalizedQuery)) return TITLE_PREFIX;
  if (normalizedTitle.includes(normalizedQuery)) return TITLE_INCLUDES;
  return 0;
}

function scoreEntry(
  entry: SearchEntry,
  tokens: string[],
  normalizedQuery: string,
): number | null {
  const title = normalizeVietnamese(entry.title);
  const description = normalizeVietnamese(entry.description);
  const keywords = normalizeVietnamese(entry.keywords.join(" "));
  const hub = normalizeVietnamese(entry.hub);

  /* AND: mọi token phải xuất hiện ở một trong các trường được index. */
  for (const token of tokens) {
    if (
      !title.includes(token) &&
      !description.includes(token) &&
      !keywords.includes(token) &&
      !hub.includes(token)
    ) {
      return null;
    }
  }

  let score = titleScore(entry.title, normalizedQuery);
  if (description.includes(normalizedQuery)) score += DESCRIPTION_INCLUDES;
  if (keywords.includes(normalizedQuery)) score += KEYWORD_INCLUDES;

  /* Query nhiều từ: cộng điểm theo từng token khớp tiêu đề. */
  if (tokens.length > 1) {
    for (const token of tokens) {
      if (title.includes(token)) score += 50;
    }
  }

  return score;
}

function collectHubHrefs(entries: SearchEntry[]): Map<string, string> {
  const hrefs = new Map<string, string>();
  for (const entry of entries) {
    if (entry.kind === "Hub" && !hrefs.has(entry.hub)) {
      hrefs.set(entry.hub, entry.href);
    }
  }
  return hrefs;
}

/**
 * Tìm kiếm thuần trên corpus đã index (không bao giờ chạm Google Drive).
 * - Query rỗng: tối đa 4 hub gợi ý.
 * - Query khác rỗng: AND theo token, xếp điểm giảm dần, tối đa 5/hub và 30 tổng.
 */
export function searchCorpus(
  entries: SearchEntry[],
  rawQuery: string,
): SearchResult {
  const unique: SearchEntry[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    unique.push(entry);
  }

  const hubHrefs = collectHubHrefs(unique);
  const normalizedQuery = normalizeVietnamese(rawQuery);
  const tokens = tokenizeVietnamese(rawQuery);

  if (!normalizedQuery) {
    const hubEntries = unique.filter((entry) => entry.kind === "Hub");
    const picks = hubEntries.slice(0, MAX_SUGGESTIONS);
    return {
      groups: picks.map((entry) => ({
        hub: entry.hub,
        href: entry.href,
        hits: [{ entry, score: TITLE_EXACT }],
      })),
      total: picks.length,
      suggestions: true,
    };
  }

  const scored: Array<{ entry: SearchEntry; score: number; order: number }> = [];
  unique.forEach((entry, order) => {
    const score = scoreEntry(entry, tokens, normalizedQuery);
    if (score !== null) scored.push({ entry, score, order });
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.entry.title.length !== b.entry.title.length) {
      return a.entry.title.length - b.entry.title.length;
    }
    return a.order - b.order;
  });

  const groups = new Map<string, SearchGroup>();
  for (const { entry, score } of scored) {
    let group = groups.get(entry.hub);
    if (!group) {
      group = {
        hub: entry.hub,
        href: hubHrefs.get(entry.hub) ?? entry.href,
        hits: [],
      };
      groups.set(entry.hub, group);
    }
    if (group.hits.length >= MAX_PER_GROUP) continue;
    group.hits.push({ entry, score });
  }

  const limited: SearchGroup[] = [];
  let total = 0;
  for (const group of groups.values()) {
    if (total >= MAX_TOTAL) break;
    const room = Math.min(group.hits.length, MAX_TOTAL - total);
    if (room <= 0) break;
    limited.push({ ...group, hits: group.hits.slice(0, room) });
    total += room;
  }

  return { groups: limited, total, suggestions: false };
}
