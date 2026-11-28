"use client";

import { useState } from "react";

import { Bookmark } from "@/components/icons";
import { useSaved } from "@/lib/saved/use-saved";
import { removeSavedItem, saveItem } from "@/lib/saved/storage";

import styles from "./save-button.module.css";

type SaveButtonProps = {
  savedKey: string;
  /** Tiêu đề hiển thị cho screen reader, không lưu vào localStorage. */
  label: string;
  className?: string;
};

export default function SaveButton({
  savedKey,
  label,
  className,
}: SaveButtonProps) {
  const snapshot = useSaved();
  const saved = snapshot.items.some((item) => item.k === savedKey);
  const [message, setMessage] = useState("");

  const blocked =
    snapshot.status === "corrupt" || snapshot.status === "unavailable";

  const toggle = () => {
    setMessage("");
    if (saved) {
      const result = removeSavedItem(savedKey);
      if (!result.ok) setMessage("Không bỏ lưu được trên trình duyệt này.");
      return;
    }
    const result = saveItem(savedKey);
    if (result.ok) return;
    if (result.status === "limit_reached") {
      setMessage("Danh sách đã lưu đã đủ 100 mục. Hãy bỏ lưu bớt trước.");
    } else if (result.status === "corrupt") {
      setMessage("Dữ liệu đã lưu bị lỗi. Mở trang Đã lưu để đặt lại.");
    } else {
      setMessage("Trình duyệt không cho phép lưu. Kiểm tra chế độ riêng tư.");
    }
  };

  return (
    <span className={styles.wrap}>
      <button
        type="button"
        className={`${styles.button} ${className ?? ""}`}
        aria-pressed={saved}
        aria-label={saved ? `Bỏ lưu ${label}` : `Lưu ${label}`}
        disabled={blocked}
        onClick={toggle}
      >
        <Bookmark className={styles.icon} aria-hidden="true" />
        <span>{saved ? "Đã lưu" : "Lưu"}</span>
      </button>
      <span className={styles.srOnly} role="status">
        {message}
      </span>
    </span>
  );
}
