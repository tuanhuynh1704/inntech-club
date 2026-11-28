"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Search } from "@/components/icons";
import { searchShortcutFor } from "@/lib/search/shortcuts";

import styles from "./search.module.css";

const RETRY_KEY = "inntech.search.retry";

const SearchDialog = dynamic(() => import("./search-dialog"), {
  ssr: false,
  loading: () => (
    <div className={styles.overlay}>
      <div className={styles.dialog} role="status" aria-live="polite">
        <p className={styles.loading}>Đang tải tìm kiếm…</p>
      </div>
    </div>
  ),
});

type BoundaryProps = {
  children: ReactNode;
};

type BoundaryState = { failed: boolean };

/** Lỗi tải chunk tìm kiếm: giữ fallback nhẹ, không kéo engine vào header. */
class SearchBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  private retry = () => {
    try {
      sessionStorage.setItem(RETRY_KEY, "1");
    } catch {
      /* Storage bị chặn: vẫn reload như lần thử cuối. */
    }
    window.location.reload();
  };

  render() {
    if (this.state.failed) {
      return (
        <div className={styles.overlay}>
          <div className={styles.dialog} role="alertdialog" aria-label="Lỗi tìm kiếm">
            <div className={styles.error}>
              <p>Không tải được ô tìm kiếm. Bạn có thể xem danh sách hub ngay.</p>
              <div className={styles.errorActions}>
                <button type="button" className={styles.retry} onClick={this.retry}>
                  Thử lại
                </button>
                <Link href="/#hubs" prefetch={false}>
                  Xem danh sách hub
                </Link>
              </div>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

type SearchTriggerProps = {
  className?: string;
  iconClassName?: string;
};

/* Hydration-safe: server luôn false, client true sau khi mount. */
const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function readRetryFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(RETRY_KEY) === "1";
  } catch {
    return false;
  }
}

export default function SearchTrigger({
  className,
  iconClassName,
}: SearchTriggerProps) {
  const mounted = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot,
  );
  /* Đọc cờ retry ngay khi khởi tạo state: mở dialog mà không setState
     trong effect. Cờ được xoá sau mount để chỉ dùng một lần. */
  const [retryRequested] = useState(readRetryFlag);
  const [open, setOpen] = useState(retryRequested);
  const [hasOpened, setHasOpened] = useState(retryRequested);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!retryRequested) return;
    try {
      sessionStorage.removeItem(RETRY_KEY);
    } catch {
      /* Storage bị chặn: bỏ qua. */
    }
  }, [retryRequested]);

  useEffect(() => {
    if (!mounted) return;

    const onKeyDown = (event: KeyboardEvent) => {
      /* Cả Ctrl/Cmd+K lẫn "/" đều bỏ qua khi đang gõ trong input/textarea/
         contenteditable — tránh cướp phím của trình duyệt/editor. */
      if (searchShortcutFor(event) !== "open") return;
      event.preventDefault();
      setHasOpened(true);
      setOpen(true);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mounted]);

  /* Trước hydration: link thật tới #hubs, hoạt động cả khi không có JS. */
  if (!mounted) {
    return (
      <Link
        className={className}
        href="/#hubs"
        aria-label="Tìm kiếm — xem danh sách hub"
      >
        <Search className={iconClassName} />
      </Link>
    );
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={className}
        aria-label="Tìm kiếm toàn website"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setHasOpened(true);
          setOpen(true);
        }}
      >
        <Search className={iconClassName} />
      </button>
      {hasOpened && open
        ? createPortal(
            <SearchBoundary>
              <SearchDialog
                onClose={() => setOpen(false)}
                returnFocusRef={buttonRef}
              />
            </SearchBoundary>,
            document.body,
          )
        : null}
    </>
  );
}
