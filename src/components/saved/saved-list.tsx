"use client";

import Link from "next/link";
import { useState } from "react";

import { ExternalLink } from "@/components/icons";
import {
  resolveDriveSavedItem,
  type DriveDoc,
  type ResolvedSavedItem,
} from "@/lib/saved/drive-resolve";
import {
  getSavedEntry,
  savedGroupFor,
  type SavedEntry,
} from "@/lib/saved/registry";
import { resetSaved, removeSavedItem, type SavedStatus } from "@/lib/saved/storage";
import { useSaved } from "@/lib/saved/use-saved";
import { resolveSafeHref } from "@/lib/url-safety";

import styles from "./saved.module.css";

export type { DriveDoc };

type SavedListProps = {
  driveDocs: DriveDoc[] | null;
  /** true khi snapshot Drive tải đủ (ok, không truncated, không lỗi thư mục). */
  driveComplete: boolean;
};

const STATUS_MESSAGES: Record<SavedStatus, string> = {
  ok: "",
  corrupt: "Dữ liệu đã lưu trên trình duyệt bị lỗi hoặc quá lớn.",
  unavailable: "Trình duyệt không cho phép truy cập bộ nhớ cục bộ.",
  error: "Không ghi được vào bộ nhớ trình duyệt.",
  limit_reached: "Danh sách đã đủ 100 mục.",
};

function resolveNonDrive(key: string): ResolvedSavedItem {
  const entry: SavedEntry | null = getSavedEntry(key);
  if (!entry) {
    return {
      key,
      title: "Mục không còn khả dụng",
      description: "Mục này không còn trong danh mục hiện tại.",
      href: "",
      group: savedGroupFor(key),
      unavailable: true,
      temporary: false,
    };
  }
  const safe = resolveSafeHref(entry.href);
  return {
    key,
    title: entry.title,
    description: entry.description,
    href: safe?.href ?? "",
    group: entry.group,
    unavailable: !safe,
    temporary: false,
  };
}

export default function SavedList({
  driveDocs,
  driveComplete,
}: SavedListProps) {
  const snapshot = useSaved();
  const [message, setMessage] = useState("");

  if (snapshot.status === "corrupt") {
    return (
      <div className={styles.statusPanel} role="alert">
        <h2>Danh sách đã lưu cần đặt lại</h2>
        <p>{STATUS_MESSAGES.corrupt}</p>
        <p>
          Việc lưu mới đang bị tạm chặn để tránh ghi đè dữ liệu hỏng. Đặt lại
          để bắt đầu danh sách mới.
        </p>
        <button
          type="button"
          className={styles.resetButton}
          onClick={() => {
            const result = resetSaved();
            setMessage(
              result.ok ? "Đã đặt lại danh sách đã lưu." : STATUS_MESSAGES[result.status],
            );
          }}
        >
          Đặt lại danh sách đã lưu
        </button>
        <span className={styles.srOnly} role="status">
          {message}
        </span>
      </div>
    );
  }

  if (snapshot.status === "unavailable") {
    return (
      <div className={styles.statusPanel} role="alert">
        <h2>Không truy cập được bộ nhớ trình duyệt</h2>
        <p>{STATUS_MESSAGES.unavailable}</p>
        <p>
          Hãy tắt chế độ riêng tư hoặc cho phép cookie/lưu trữ trang web rồi
          tải lại.
        </p>
      </div>
    );
  }

  if (snapshot.items.length === 0) {
    return (
      <div className={styles.empty}>
        <strong>Bạn chưa lưu mục nào.</strong>
        <span>
          Dùng nút “Lưu” trên thẻ tài liệu, cơ hội, dự án hoặc tài liệu Drive
          để gom vào đây. Danh sách chỉ nằm trên trình duyệt này.
        </span>
        <div className={styles.emptyLinks}>
          <Link href="/#hubs">Khám phá các hub</Link>
          <Link href="/kho-tai-lieu" prefetch={false}>
            Kho tài liệu
          </Link>
        </div>
      </div>
    );
  }

  /* Không lọc bỏ item Drive khi snapshot chưa complete: chúng hiển thị trạng
     thái "tạm thời không tải được" và vẫn nằm trong count ở toolbar. */
  const resolved = snapshot.items.map((item) =>
    item.k.startsWith("drive:")
      ? resolveDriveSavedItem(item.k, driveDocs, driveComplete)
      : resolveNonDrive(item.k),
  );

  const groups = new Map<string, ResolvedSavedItem[]>();
  for (const item of resolved) {
    const list = groups.get(item.group) ?? [];
    list.push(item);
    groups.set(item.group, list);
  }

  const remove = (key: string) => {
    const result = removeSavedItem(key);
    if (!result.ok) setMessage(STATUS_MESSAGES[result.status]);
  };

  return (
    <div className={styles.saved}>
      <div className={styles.toolbar}>
        <p className={styles.count}>
          {snapshot.items.length} / 100 mục · chỉ lưu trên trình duyệt này
        </p>
        <span className={styles.srOnly} role="status">
          {message}
        </span>
      </div>

      {Array.from(groups, ([group, items]) => (
        <section key={group} className={styles.group} aria-label={group}>
          <h2 className={styles.groupTitle}>{group}</h2>
          <div className={styles.grid}>
            {items.map((item) => {
              const safe = item.href ? resolveSafeHref(item.href) : null;
              return (
                <article
                  key={item.key}
                  className={styles.card}
                  data-unavailable={item.unavailable ? "true" : undefined}
                >
                  <div className={styles.cardMain}>
                    <h3 className={styles.cardTitle}>{item.title}</h3>
                    {item.description ? (
                      <p className={styles.cardDesc}>{item.description}</p>
                    ) : null}
                  </div>
                  <div className={styles.cardActions}>
                    {safe ? (
                      <a
                        className={styles.open}
                        href={safe.href}
                        {...(safe.external
                          ? {
                              target: "_blank",
                              rel: "noopener noreferrer",
                            }
                          : {})}
                      >
                        Mở
                        <ExternalLink aria-hidden="true" />
                      </a>
                    ) : (
                      <span
                        className={
                          item.temporary ? styles.pending : styles.missing
                        }
                      >
                        {item.temporary
                          ? "Tạm thời không tải được"
                          : "Không còn khả dụng"}
                      </span>
                    )}
                    <button
                      type="button"
                      className={styles.remove}
                      aria-label={`Bỏ lưu ${item.title}`}
                      onClick={() => remove(item.key)}
                    >
                      Bỏ lưu
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
