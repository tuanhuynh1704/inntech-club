import type { Metadata } from "next";

import { absoluteUrl } from "@/lib/site";

/** Admin không bao giờ index; canonical self để tránh trùng lặp. */
export function adminMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: absoluteUrl(path) },
    robots: {
      index: false,
      follow: false,
      noarchive: true,
      googleBot: { index: false, follow: false, noimageindex: true },
    },
  };
}
