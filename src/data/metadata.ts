import type { Metadata } from "next";

import { absoluteUrl, isProductionSite } from "@/lib/site";

/** Tiêu đề/description gốc của Home, dùng chung cho layout và trang chủ. */
export const HOME_TITLE =
  "INNTECH CLUB — Câu lạc bộ Công nghệ và Sáng tạo NTTU";
export const HOME_DESCRIPTION =
  "INNTECH CLUB là cộng đồng học thuật – khởi nghiệp của sinh viên Trường Đại học Nguyễn Tất Thành, kết nối công nghệ, tri thức và nguồn lực để thúc đẩy đổi mới sáng tạo.";

/** Ảnh OG fallback dùng chung (route `src/app/opengraph-image.tsx`). */
export const OG_IMAGE_PATH = "/opengraph-image";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_ALT = "INNTECH CLUB — INNOVATE • CONNECT • INSPIRE";

export function ogImage(url: string = absoluteUrl(OG_IMAGE_PATH)) {
  return {
    url,
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    alt: OG_IMAGE_ALT,
  };
}

/**
 * Metadata cho một route public: canonical tuyệt đối, OG/Twitter tuyệt đối,
 * và noindex khi không phải production.
 */
export function buildHubMetadata({
  title,
  description,
  path,
  image,
}: {
  title: string;
  description: string;
  path: string;
  image?: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: absoluteUrl(path) },
    openGraph: {
      title,
      description,
      url: absoluteUrl(path),
      type: "website",
      locale: "vi_VN",
      siteName: "INNTECH CLUB",
      images: [ogImage(image ? absoluteUrl(image) : undefined)],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image ? absoluteUrl(image) : absoluteUrl(OG_IMAGE_PATH)],
    },
    ...(isProductionSite
      ? {}
      : { robots: { index: false, follow: false } }),
  };
}
