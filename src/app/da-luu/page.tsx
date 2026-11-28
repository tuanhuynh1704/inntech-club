import type { CSSProperties } from "react";
import { Suspense } from "react";

import CrossHubCta from "@/components/hub/cross-hub-cta";
import { buildHubMetadata } from "@/data/metadata";
import { getLibrarySnapshot } from "@/lib/drive";
import {
  isDriveSnapshotComplete,
  type DriveDoc,
} from "@/lib/saved/drive-resolve";

import SavedClient from "./saved-client";
import styles from "./page.module.css";
import ui from "@/components/hub/hub-ui.module.css";

export const metadata = {
  ...buildHubMetadata({
    title: "Đã lưu — INNTECH CLUB",
    description:
      "Danh sách mục bạn đã lưu trên trình duyệt: tài liệu, cơ hội, dự án, mentor và tài liệu Google Drive của INNTECH CLUB.",
    path: "/da-luu",
  }),
  robots: { index: false, follow: true },
};

async function SavedData() {
  const snapshot = await getLibrarySnapshot();
  const driveDocs: DriveDoc[] | null =
    snapshot.status === "ok"
      ? snapshot.docs.map((doc) => ({
          id: doc.id,
          title: doc.title,
          driveUrl: doc.driveUrl,
          previewUrl: doc.previewUrl,
          downloadUrl: doc.downloadUrl,
        }))
      : null;
  const driveComplete = isDriveSnapshotComplete(snapshot);

  return <SavedClient driveDocs={driveDocs} driveComplete={driveComplete} />;
}

function SavedSkeleton() {
  return (
    <div className={styles.skeleton} role="status" aria-live="polite">
      <span className={ui.srOnly}>Đang tải danh sách đã lưu…</span>
      <span className={styles.skeletonLine} />
      <span className={styles.skeletonLine} />
      <span className={styles.skeletonLineShort} />
    </div>
  );
}

export default function Page() {
  return (
    <main
      id="main"
      className={ui.hubPage}
      style={{ "--hub-accent": "#0e7490" } as CSSProperties}
    >
      <section className={`${ui.section} ${ui.sectionAnchor}`}>
        <div className={`${ui.container} ${styles.inner}`}>
          <header className={styles.pageHead}>
            <p className={styles.eyebrow}>Bộ sưu tập cá nhân</p>
            <h1 className={styles.title}>Đã lưu</h1>
            <p className={styles.lead}>
              Những mục bạn đánh dấu “Lưu” được gom ở đây. Dữ liệu chỉ nằm
              trong trình duyệt này — không cần đăng nhập và không đồng bộ
              giữa các thiết bị.
            </p>
          </header>

          <Suspense fallback={<SavedSkeleton />}>
            <SavedData />
          </Suspense>
        </div>
      </section>

      <CrossHubCta
        currentId="da-luu"
        ids={["learning-hub", "opportunity-hub", "project-hub"]}
        title="Tiếp tục khám phá"
        description="Mở Learning Hub để học, Opportunity Hub để tìm cơ hội hoặc Project Hub để xem dự án sinh viên."
      />
    </main>
  );
}
