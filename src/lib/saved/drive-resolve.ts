/**
 * Phân giải item Drive đã lưu khi dựng trang /da-luu (thuần, testable).
 *
 * Nguyên tắc:
 * - Snapshot Drive chỉ "complete" khi status ok, không truncated và không có
 *   failedFolders (design C1). Khi chưa complete, KHÔNG được coi là "đã bị
 *   xoá": item hiển thị trạng thái tạm thời không tải được, giữ nguyên count.
 * - Chỉ khi snapshot complete mà không tìm thấy doc mới báo "không còn trong kho".
 */

export type DriveDoc = {
  id: string;
  title: string;
  driveUrl: string;
  previewUrl: string;
  downloadUrl: string;
};

export type ResolvedSavedItem = {
  key: string;
  title: string;
  description: string;
  href: string;
  group: string;
  unavailable: boolean;
  /** true khi không tải được tạm thời (snapshot chưa đủ) — không phải mất. */
  temporary: boolean;
};

const DRIVE_TEMP_UNAVAILABLE_TITLE = "Tài liệu tạm thời không tải được";
const DRIVE_MISSING_TITLE = "Tài liệu không còn trong kho";

export type DriveSnapshotLike = {
  status: string;
  truncated?: boolean;
  failedFolders?: number;
};

/** complete = ok && !truncated && failedFolders === 0. */
export function isDriveSnapshotComplete(snapshot: DriveSnapshotLike): boolean {
  return (
    snapshot.status === "ok" &&
    snapshot.truncated !== true &&
    snapshot.failedFolders === 0
  );
}

export function resolveDriveSavedItem(
  key: string,
  docs: readonly DriveDoc[] | null,
  complete: boolean,
): ResolvedSavedItem {
  const id = key.slice("drive:".length);
  const doc = docs?.find((entry) => entry.id === id);
  if (doc) {
    return {
      key,
      title: doc.title,
      description: "Tài liệu trong Kho tài liệu",
      href: doc.driveUrl,
      group: "Kho tài liệu",
      unavailable: false,
      temporary: false,
    };
  }
  if (!complete) {
    return {
      key,
      title: DRIVE_TEMP_UNAVAILABLE_TITLE,
      description:
        "Kho tài liệu chưa sẵn sàng hoặc mới tải một phần. Mục vẫn được giữ — hãy thử lại sau.",
      href: "",
      group: "Kho tài liệu",
      unavailable: true,
      temporary: true,
    };
  }
  return {
    key,
    title: DRIVE_MISSING_TITLE,
    description: "Tài liệu đã bị xoá hoặc không còn chia sẻ công khai.",
    href: "",
    group: "Kho tài liệu",
    unavailable: true,
    temporary: false,
  };
}
