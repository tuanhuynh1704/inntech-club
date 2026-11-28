import type { Metadata } from "next";

import AdminLoginForm from "@/components/admin/login-form";

import { adminMetadata } from "../metadata";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = adminMetadata({
  title: "Đăng nhập quản trị",
  description: "Đăng nhập khu vực quản trị nội bộ INNTECH CLUB.",
  path: "/admin/login",
});

export default function Page() {
  return (
    <main id="main" className={styles.page}>
      <div className={styles.container}>
        <p className={styles.eyebrow}>Khu vực nội bộ</p>
        <h1 className={styles.title}>Đăng nhập quản trị</h1>
        <p className={styles.lead}>
          Trang này dành cho quản trị viên xử lý yêu cầu và hồ sơ ứng tuyển.
          Toàn bộ nội dung không được lập chỉ mục và không xuất hiện trong
          sitemap.
        </p>
        <AdminLoginForm />
      </div>
    </main>
  );
}
