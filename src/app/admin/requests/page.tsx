import type { Metadata } from "next";

import AdminCollection from "@/components/admin/collection-view";

import { adminMetadata } from "../metadata";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = adminMetadata({
  title: "Yêu cầu liên hệ",
  description: "Danh sách yêu cầu liên hệ gửi tới INNTECH CLUB.",
  path: "/admin/requests",
});

export default function Page() {
  return (
    <main id="main" className={styles.page}>
      <div className={styles.container}>
        <p className={styles.eyebrow}>Khu vực nội bộ</p>
        <h1 className={styles.title}>Yêu cầu liên hệ</h1>
        <p className={styles.lead}>
          Duyệt yêu cầu theo loại và trạng thái. Nội dung chi tiết chỉ được tải
          sau khi phiên quản trị hợp lệ.
        </p>
        <AdminCollection collection="requests" />
      </div>
    </main>
  );
}
