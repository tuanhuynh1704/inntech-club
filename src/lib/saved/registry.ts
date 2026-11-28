import { aiTools, cvTemplates, prompts, studyTools, templates } from "@/data/student-hub";
import {
  documents,
  learningPaths,
  skillGroups,
  slides,
  videos,
} from "@/data/learning-hub";
import {
  competitions,
  events,
  hackathons,
  jobs,
  scholarships,
} from "@/data/opportunity-hub";
import { projects } from "@/data/project-hub";
import { mentors } from "@/data/mentor-hub";
import { marketplaceProducts, showcaseProducts } from "@/data/marketplace";
import { challenges } from "@/data/community";
import { caseStudies, services } from "@/data/business-connect";

import { splitSavedKey, type SavedKind } from "./identity";

export type SavedEntry = {
  key: string;
  title: string;
  description: string;
  href: string;
  group: string;
};

const GROUPS: Record<SavedKind, string> = {
  "ai-tool": "Student Hub",
  "study-tool": "Student Hub",
  "cv-template": "Student Hub",
  template: "Student Hub",
  prompt: "Student Hub",
  document: "Learning Hub",
  slide: "Learning Hub",
  video: "Learning Hub",
  skill: "Learning Hub",
  path: "Learning Hub",
  event: "Opportunity Hub",
  competition: "Opportunity Hub",
  hackathon: "Opportunity Hub",
  scholarship: "Opportunity Hub",
  job: "Opportunity Hub",
  project: "Project Hub",
  mentor: "Mentor Hub",
  product: "Marketplace",
  challenge: "Community",
  service: "Doanh nghiệp",
  case: "Doanh nghiệp",
  drive: "Kho tài liệu",
};

type RegistrySource = {
  kind: SavedKind;
  href: string;
  items: Array<{ id: string; title: string; description?: string }>;
};

const SOURCES: RegistrySource[] = [
  { kind: "ai-tool", href: "/student-hub#ai-tools", items: aiTools },
  { kind: "study-tool", href: "/student-hub#study-tools", items: studyTools },
  { kind: "cv-template", href: "/student-hub#cv", items: cvTemplates },
  { kind: "template", href: "/student-hub#templates", items: templates },
  { kind: "prompt", href: "/student-hub#prompt", items: prompts },
  { kind: "document", href: "/learning-hub#tai-lieu", items: documents },
  { kind: "slide", href: "/learning-hub#slide", items: slides },
  { kind: "video", href: "/learning-hub#video", items: videos },
  {
    kind: "skill",
    href: "/learning-hub#skills",
    items: skillGroups.map((group) => ({
      id: group.id,
      title: group.title,
      description: group.description,
    })),
  },
  {
    kind: "path",
    href: "/learning-hub#lo-trinh",
    items: learningPaths.map((path) => ({
      id: path.id,
      title: path.title,
      description: path.description,
    })),
  },
  { kind: "event", href: "/opportunity-hub#su-kien", items: events },
  {
    kind: "competition",
    href: "/opportunity-hub#cuoc-thi",
    items: competitions,
  },
  { kind: "hackathon", href: "/opportunity-hub#hackathon", items: hackathons },
  {
    kind: "scholarship",
    href: "/opportunity-hub#hoc-bong",
    items: scholarships,
  },
  { kind: "job", href: "/opportunity-hub#jobs", items: jobs },
  {
    kind: "project",
    href: "/project-hub#du-an",
    items: projects.map((project) => ({
      id: project.id,
      title: project.name,
      description: project.description,
    })),
  },
  {
    kind: "mentor",
    href: "/mentor-hub#mentors",
    items: mentors.map((mentor) => ({
      id: mentor.id,
      title: `${mentor.name}${mentor.title ? ` — ${mentor.title}` : ""}`,
      description: mentor.note,
    })),
  },
  {
    kind: "product",
    href: "/marketplace#showcase",
    items: [...showcaseProducts, ...marketplaceProducts],
  },
  {
    kind: "challenge",
    href: "/community#challenge",
    items: challenges,
  },
  {
    kind: "service",
    href: "/business-connect#dich-vu",
    items: services,
  },
  {
    kind: "case",
    href: "/business-connect#dich-vu",
    items: caseStudies.map((study) => ({
      id: study.id,
      title: study.project,
      description: study.description,
    })),
  },
];

let index: Map<string, SavedEntry> | null = null;

function buildIndex(): Map<string, SavedEntry> {
  const map = new Map<string, SavedEntry>();
  for (const source of SOURCES) {
    for (const item of source.items) {
      const key = `${source.kind}:${item.id}`;
      if (map.has(key)) continue;
      map.set(key, {
        key,
        title: item.title,
        description: item.description ?? "",
        href: source.href,
        group: GROUPS[source.kind],
      });
    }
  }
  return map;
}

export function getSavedEntry(key: string): SavedEntry | null {
  const parts = splitSavedKey(key);
  if (!parts || parts.kind === "drive") return null;
  index ??= buildIndex();
  return index.get(key) ?? null;
}

export function savedGroupFor(key: string): string {
  const parts = splitSavedKey(key);
  return (parts && GROUPS[parts.kind]) || "Khác";
}
