"use client";

import dynamic from "next/dynamic";

import type { DriveDoc } from "@/components/saved/saved-list";

const SavedList = dynamic(() => import("@/components/saved/saved-list"), {
  ssr: false,
  loading: () => (
    <p role="status">Đang tải danh sách đã lưu…</p>
  ),
});

export default function SavedClient(props: {
  driveDocs: DriveDoc[] | null;
  driveComplete: boolean;
}) {
  return <SavedList {...props} />;
}
