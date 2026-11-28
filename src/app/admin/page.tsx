import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { adminMetadata } from "./metadata";

export const metadata: Metadata = adminMetadata({
  title: "Quản trị",
  description: "Khu vực quản trị nội bộ của INNTECH CLUB.",
  path: "/admin",
});

export default function Page(): never {
  redirect("/admin/login");
}
