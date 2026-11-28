import type { MetadataRoute } from "next";

import { getPublishedProjectSummaries } from "@/data/project-publication";
import { absoluteUrl } from "@/lib/site";

/** 11 route public cố định (Home + 9 hub + Kho tài liệu). */
const BASELINE_PATHS = [
  "/",
  "/about",
  "/business-connect",
  "/community",
  "/learning-hub",
  "/marketplace",
  "/mentor-hub",
  "/opportunity-hub",
  "/project-hub",
  "/student-hub",
  "/kho-tai-lieu",
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const urls: string[] = [];
  const seen = new Set<string>();

  const push = (path: string) => {
    const url = absoluteUrl(path);
    if (seen.has(url)) return;
    seen.add(url);
    urls.push(url);
  };

  for (const path of BASELINE_PATHS) push(path);
  for (const project of getPublishedProjectSummaries()) {
    push(`/project-hub/${project.slug}`);
  }

  return urls.map((url) => ({ url }));
}
