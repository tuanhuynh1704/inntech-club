import {
  competitions,
  events,
  hackathons,
  jobs,
  scholarships,
} from "@/data/opportunity-hub";
import type { OpportunityItem } from "@/data/opportunity-hub";

/**
 * Mỗi nhóm dữ liệu cơ hội gắn với đúng một anchor trên trang
 * /opportunity-hub. Anchor này dùng cho ICS (URL) và RSS (link).
 */
export const OPPORTUNITY_ANCHORS = {
  events: "su-kien",
  competitions: "cuoc-thi",
  hackathons: "hackathon",
  scholarships: "hoc-bong",
  jobs: "jobs",
} as const;

export type OpportunityGroup = keyof typeof OPPORTUNITY_ANCHORS;

export type OpportunityRecord = {
  group: OpportunityGroup;
  anchor: string;
  item: OpportunityItem;
};

/** Toàn bộ item, kèm nhóm/anchor; kiểm tra mapping ngay khi load. */
export const opportunityRecords: OpportunityRecord[] = [
  ...events.map((item) => ({ group: "events" as const, item })),
  ...competitions.map((item) => ({ group: "competitions" as const, item })),
  ...hackathons.map((item) => ({ group: "hackathons" as const, item })),
  ...scholarships.map((item) => ({ group: "scholarships" as const, item })),
  ...jobs.map((item) => ({ group: "jobs" as const, item })),
].map(({ group, item }) => {
  const anchor = OPPORTUNITY_ANCHORS[group];
  if (!anchor) {
    throw new Error(
      `[opportunity] Nhóm "${group}" chưa có anchor trên /opportunity-hub#…`,
    );
  }
  return { group, anchor, item };
});

export function opportunityAnchorPath(anchor: string): string {
  return `/opportunity-hub#${anchor}`;
}
