import Link from "next/link";

import styles from "./not-found.module.css";

export default function NotFound() {
  return (
    <main id="main" className={styles.page}>
      {/* Next đã tự chèn noindex; thẻ này giữ chủ đích rõ ràng cho trang 404. */}
      <meta name="robots" content="noindex, nofollow" />
      <div className={styles.card}>
        <span className={styles.code} aria-hidden="true">
          404
        </span>
        <p className={styles.eyebrow}>Không tìm thấy trang</p>
        <h1 className={styles.title}>
          Đường dẫn này không tồn tại hoặc đã được di chuyển
        </h1>
        <p className={styles.text}>
          Có thể bạn gõ sai địa chỉ, hoặc trang đã đổi tên. Hãy quay về trang
          chủ hoặc mở danh sách hub để tìm đúng nơi bạn cần.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/">
            Về trang chủ
          </Link>
          <Link className={styles.secondary} href="/#hubs">
            Xem danh sách hub
          </Link>
          <Link className={styles.secondary} href="/kho-tai-lieu">
            Kho tài liệu
          </Link>
        </div>
      </div>
    </main>
  );
}
