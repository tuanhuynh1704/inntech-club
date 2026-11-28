import type { Metadata } from "next";

import AdminCollection from "@/components/admin/collection-view";

import { adminMetadata } from "../metadata";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = adminMetadata({
  title: "Hồ sơ ứng tuyển",
  description: "Danh sách hồ sơ ứng tuyển thành viên INNTECH CLUB.",
  path: "/admin/applications",
});

export default function Page() {
  return (
    <main id="main" className={styles.page}>
      <div className={styles.container}>
        <p className={styles.eyebrow}>Khu vực nội bộ</p>
        <h1 className={styles.title}>Hồ sơ ứng tuyển</h1>
        <p className={styles.lead}>
          Duyệt hồ sơ theo trạng thái. Nội dung chi tiết chỉ được tải sau khi
          phiên quản trị hợp lệ.
        </p>
        <AdminCollection collection="applications" />
      </div>
    </main>
  );
}
