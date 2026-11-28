import { projects } from "./project-hub";
import { getProjectPublication } from "./project-publication";

/**
 * Hồ sơ chi tiết chỉ tồn tại ở server. Không import từ client hoặc proxy:
 * nội dung chưa publish không được rò rỉ vào bundle/edge.
 */
export type ProjectSource = {
  label: string;
  url: string;
};

export type ProjectDetail = {
  id: string;
  context: string;
  role: string;
  result: string;
  sources: ProjectSource[];
};

/** Hiện chưa có hồ sơ chi tiết nào: mọi dự án vẫn ở trạng thái draft. */
export const projectDetails: ProjectDetail[] = [];

const detailIds = new Set<string>();
for (const detail of projectDetails) {
  if (detailIds.has(detail.id)) {
    throw new Error(`[project-details] Hồ sơ trùng id "${detail.id}".`);
  }
  if (!detail.context || !detail.role || !detail.result) {
    throw new Error(
      `[project-details] Hồ sơ "${detail.id}" thiếu context/role/result.`,
    );
  }
  if (!detail.sources.length) {
    throw new Error(
      `[project-details] Hồ sơ "${detail.id}" cần ít nhất một nguồn.`,
    );
  }
  detailIds.add(detail.id);
}

const detailById = new Map(projectDetails.map((detail) => [detail.id, detail]));

for (const project of projects) {
  const record = getProjectPublication(project.id);
  if (record?.publication !== "published") continue;
  if (!detailById.has(project.id)) {
    throw new Error(
      `[project-details] "${record.slug}" đã published nhưng chưa có hồ sơ chi tiết.`,
    );
  }
}

export function getProjectDetail(id: string): ProjectDetail | undefined {
  return detailById.get(id);
}
