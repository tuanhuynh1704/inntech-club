import { getSavedEntry } from "@/lib/saved/registry";

import type { SearchGroup, SearchHit } from "./engine";

export type SearchOption = {
  id: string;
  title: string;
  description: string;
  href: string;
  hub: string;
  kind: string;
  groupIndex: number;
  /** Khóa lưu chuẩn (`kind:id`) nếu mục hỗ trợ Lưu; null nếu không. */
  savedKey: string | null;
};

/**
 * Map prefix id của search index → SavedKind tương ứng.
 * Thứ tự có ý nghĩa: prefix dài/đặc thù phải đứng trước prefix ngắn.
 */
const SAVE_PREFIXES: ReadonlyArray<{ prefix: string; kind: string }> = [
  { prefix: "ai-tool-", kind: "ai-tool" },
  { prefix: "study-tool-", kind: "study-tool" },
  { prefix: "cv-", kind: "cv-template" },
  { prefix: "template-", kind: "template" },
  { prefix: "prompt-", kind: "prompt" },
  { prefix: "document-", kind: "document" },
  { prefix: "slide-", kind: "slide" },
  { prefix: "video-", kind: "video" },
  { prefix: "skill-", kind: "skill" },
  { prefix: "path-", kind: "path" },
  { prefix: "event-", kind: "event" },
  { prefix: "competition-", kind: "competition" },
  { prefix: "hackathon-", kind: "hackathon" },
  { prefix: "scholarship-", kind: "scholarship" },
  { prefix: "job-", kind: "job" },
  { prefix: "project-", kind: "project" },
  { prefix: "mentor-", kind: "mentor" },
  { prefix: "showcase-", kind: "product" },
  { prefix: "product-", kind: "product" },
  { prefix: "challenge-", kind: "challenge" },
  { prefix: "service-", kind: "service" },
  { prefix: "case-", kind: "case" },
];

/**
 * Ứng viên khóa lưu cho một search id. Một số section bỏ prefix gốc khi dựng
 * id (`cv-`, `prompt-`, `template-`), nên thử cả id rút gọn lẫn id đầy đủ.
 */
export function savedKeyCandidates(
  searchId: string,
): { kind: string; keys: string[] } | null {
  const match = SAVE_PREFIXES.find(({ prefix }) => searchId.startsWith(prefix));
  if (!match) return null;
  const rest = searchId.slice(match.prefix.length);
  const keys = [`${match.kind}:${rest}`];
  const full = `${match.kind}:${searchId}`;
  if (full !== keys[0]) keys.push(full);
  return { kind: match.kind, keys };
}

/** Trả khóa lưu hợp lệ đầu tiên tồn tại trong registry, hoặc null. */
export function savedKeyForSearchId(
  searchId: string,
  exists: (key: string) => boolean = (key) => getSavedEntry(key) !== null,
): string | null {
  const candidates = savedKeyCandidates(searchId);
  if (!candidates) return null;
  return candidates.keys.find(exists) ?? null;
}

/** Flatten nhóm kết quả thành danh sách option cho combobox/listbox. */
export function flattenSearchGroups(groups: SearchGroup[]): SearchOption[] {
  const options: SearchOption[] = [];
  groups.forEach((group, groupIndex) => {
    group.hits.forEach((hit: SearchHit) => {
      options.push({
        id: `search-option-${hit.entry.id}`,
        title: hit.entry.title,
        description: hit.entry.description,
        href: hit.entry.href,
        hub: group.hub,
        kind: hit.entry.kind,
        groupIndex,
        savedKey: savedKeyForSearchId(hit.entry.id),
      });
    });
  });
  return options;
}
