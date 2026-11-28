import { projects } from "./project-hub";

/**
 * Ấn bản công khai của từng dự án. `project-hub.ts` vẫn là teaser dùng cho
 * card/search/save; module này chỉ quyết định slug và trạng thái public.
 * Toàn bộ dự án hiện là bản nháp: chưa có trang chi tiết nào được public.
 */
export type ProjectPublication = {
  id: string;
  slug: string;
  publication: "draft" | "published";
  /** RFC3339 bắt buộc khi `publication === "published"`. */
  publishedAt?: string;
};

export const PROJECT_SLUG_MAX_LENGTH = 64;
export const PROJECT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RFC3339_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

const records: ProjectPublication[] = [
  {
    id: "eaagri",
    slug: "eaagri",
    publication: "draft",
  },
  {
    id: "sports-connect",
    slug: "sports-connect",
    publication: "draft",
  },
  {
    id: "dia-plus",
    slug: "dia-plus",
    publication: "draft",
  },
  {
    id: "weavecarbon",
    slug: "weavecarbon",
    publication: "draft",
  },
  {
    id: "recyclebike",
    slug: "recyclebike",
    publication: "draft",
  },
  {
    id: "vietfarm-go",
    slug: "vietfarm-go",
    publication: "draft",
  },
  {
    id: "ipuni-market",
    slug: "ipuni-market",
    publication: "draft",
  },
];

function assertPublicationRecords(): void {
  const projectIds = new Set(projects.map((project) => project.id));
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();

  for (const record of records) {
    if (!projectIds.has(record.id)) {
      throw new Error(
        `[project-publication] "${record.id}" không có trong danh sách dự án.`,
      );
    }
    if (seenIds.has(record.id)) {
      throw new Error(
        `[project-publication] Bản ghi trùng id "${record.id}".`,
      );
    }
    if (seenSlugs.has(record.slug)) {
      throw new Error(
        `[project-publication] Slug trùng "${record.slug}".`,
      );
    }
    if (
      record.slug.length === 0 ||
      record.slug.length > PROJECT_SLUG_MAX_LENGTH ||
      !PROJECT_SLUG_PATTERN.test(record.slug)
    ) {
      throw new Error(
        `[project-publication] Slug không hợp lệ "${record.slug}" (dự án ${record.id}).`,
      );
    }
    if (record.publication === "published") {
      if (!record.publishedAt || !RFC3339_RE.test(record.publishedAt)) {
        throw new Error(
          `[project-publication] "${record.slug}" đã published nhưng thiếu publishedAt RFC3339 hợp lệ.`,
        );
      }
    } else if (record.publishedAt) {
      throw new Error(
        `[project-publication] "${record.slug}" còn draft nhưng đã có publishedAt.`,
      );
    }
    seenIds.add(record.id);
    seenSlugs.add(record.slug);
  }

  for (const projectId of projectIds) {
    if (!seenIds.has(projectId)) {
      throw new Error(
        `[project-publication] Thiếu bản ghi publication cho dự án "${projectId}".`,
      );
    }
  }
}

assertPublicationRecords();

const byId = new Map(records.map((record) => [record.id, record]));
const bySlug = new Map(records.map((record) => [record.slug, record]));
const nameById = new Map(projects.map((project) => [project.id, project.name]));

export function getProjectPublication(
  id: string,
): ProjectPublication | undefined {
  return byId.get(id);
}

export function getProjectPublicationBySlug(
  slug: string,
): ProjectPublication | undefined {
  return bySlug.get(slug);
}

/** Toàn bộ slug (draft + published) cho generateStaticParams. */
export function getProjectSlugs(): string[] {
  return records.map((record) => record.slug);
}

export function isPublishedSlug(slug: string): boolean {
  return bySlug.get(slug)?.publication === "published";
}

export type PublishedProjectSummary = {
  id: string;
  slug: string;
  name: string;
  publishedAt: string;
};

/** Chỉ dự án đã published; hiện rỗng (toàn bộ là draft). */
export function getPublishedProjectSummaries(): PublishedProjectSummary[] {
  return records
    .filter(
      (record): record is ProjectPublication & { publishedAt: string } =>
        record.publication === "published" && Boolean(record.publishedAt),
    )
    .map((record) => ({
      id: record.id,
      slug: record.slug,
      name: nameById.get(record.id) ?? record.id,
      publishedAt: record.publishedAt,
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}
