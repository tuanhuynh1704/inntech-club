"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Search } from "@/components/icons";
import SaveButton from "@/components/saved/save-button";
import { lockScroll } from "@/components/ui/scroll-lock";
import { searchEntries } from "@/data/search-index";
import { searchCorpus } from "@/lib/search/engine";
import { flattenSearchGroups } from "@/lib/search/search-entry-map";
import { isDialogEscape } from "@/lib/search/shortcuts";

import styles from "./search.module.css";

type SearchDialogProps = {
  onClose: () => void;
  returnFocusRef: React.RefObject<HTMLElement | null>;
};

const LISTBOX_ID = "search-results";

export default function SearchDialog({
  onClose,
  returnFocusRef,
}: SearchDialogProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const result = useMemo(() => searchCorpus(searchEntries, query), [query]);
  const options = useMemo(
    () => flattenSearchGroups(result.groups),
    [result.groups],
  );
  const hubSuggestions = useMemo(
    () => flattenSearchGroups(searchCorpus(searchEntries, "").groups),
    [],
  );
  /* Vị trí bắt đầu của mỗi nhóm trong danh sách phẳng options (≤30 mục). */
  const groupStarts = useMemo(
    () =>
      result.groups.map((_, index) =>
        result.groups
          .slice(0, index)
          .reduce((sum, group) => sum + group.hits.length, 0),
      ),
    [result.groups],
  );

  const safeIndex =
    options.length === 0 ? 0 : Math.min(activeIndex, options.length - 1);
  const activeId = options[safeIndex]?.id;

  useEffect(() => {
    inputRef.current?.focus();
    const release = lockScroll();
    return release;
  }, []);

  useEffect(() => {
    if (!activeId) return;
    document
      .getElementById(activeId)
      ?.scrollIntoView({ block: "nearest", behavior: "auto" });
  }, [activeId]);

  const close = useCallback(() => {
    /* Focus ngay (đồng bộ) thay vì đợi rAF: cập nhật đóng dialog có thể
       làm input bị remove trước khi callback rAF chạy, khiến focus rơi về
       body. */
    onClose();
    returnFocusRef.current?.focus();
  }, [onClose, returnFocusRef]);

  /* Esc luôn đóng dialog, kể cả khi focus đang ở option/close button
     (không chỉ khi focus ở input). Dùng document để không phụ thuộc
     bubbling qua listbox/option. */
  useEffect(() => {
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (!isDialogEscape(event)) return;
      event.preventDefault();
      close();
    };
    document.addEventListener("keydown", onDocumentKeyDown);
    return () => document.removeEventListener("keydown", onDocumentKeyDown);
  }, [close]);

  const openHref = (href: string) => {
    onClose();
    router.push(href);
    if (!href.includes("#")) return;
    if (typeof window === "undefined") return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.setTimeout(() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      const hash = href.slice(href.indexOf("#") + 1);
      const target = hash ? document.getElementById(hash) : null;
      if (target) {
        target.classList.add("is-revealed", "is-instant");
        target.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    }, 260);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    /* Sự kiện đã được handler khác xử lý (preventDefault) thì không đóng
       dialog và không đổi focus — ví dụ component cha chặn Escape. */
    if (event.defaultPrevented || event.nativeEvent.defaultPrevented) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;

    if (event.key === "Escape") {
      if (event.defaultPrevented || event.nativeEvent.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (options.length === 0) return;
      setActiveIndex((safeIndex + 1) % options.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (options.length === 0) return;
      setActiveIndex((safeIndex - 1 + options.length) % options.length);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, options.length - 1));
      return;
    }
    if (event.key === "Enter") {
      const option = options[safeIndex];
      if (!option) return;
      event.preventDefault();
      openHref(option.href);
    }
  };

  const trapTab = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])',
    );
    if (!nodes || nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={trapTab}
    >
      <div
        ref={dialogRef}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Tìm kiếm toàn website"
      >
        <div className={styles.head}>
          <Search className={styles.searchIcon} aria-hidden="true" />
          <label htmlFor="site-search-input" className={styles.srOnly}>
            Tìm kiếm toàn website
          </label>
          <input
            ref={inputRef}
            id="site-search-input"
            className={styles.input}
            type="search"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={options.length > 0}
            aria-controls={LISTBOX_ID}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            placeholder="Tìm hub, tài liệu, cơ hội, dự án…"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onKeyDown}
          />
          <button type="button" className={styles.close} onClick={close}>
            Đóng
          </button>
        </div>

        <div className={styles.body}>
          {result.groups.length > 0 ? (
            <>
              <p className={styles.hint}>
                {result.suggestions
                  ? "Hub gợi ý"
                  : `${result.total} kết quả`}
              </p>
              <div id={LISTBOX_ID} role="listbox" aria-label="Kết quả tìm kiếm">
                {result.groups.map((group, groupIndex) => (
                  <div
                    key={`${group.hub}-${groupIndex}`}
                    className={styles.group}
                    role="group"
                    aria-label={group.hub}
                  >
                    <p className={styles.groupLabel}>{group.hub}</p>
                    {group.hits.map((hit, hitIndex) => {
                      const index = groupStarts[groupIndex] + hitIndex;
                      const option = options[index];
                      if (!option) return null;
                      return (
                        <div
                          key={option.id}
                          role="presentation"
                          className={styles.optionRow}
                        >
                          <button
                            id={option.id}
                            type="button"
                            role="option"
                            aria-selected={index === safeIndex}
                            data-active={index === safeIndex}
                            className={styles.option}
                            onMouseEnter={() => setActiveIndex(index)}
                            onClick={() => openHref(option.href)}
                          >
                            <span className={styles.optionMain}>
                              <span className={styles.optionTitle}>
                                {hit.entry.title}
                              </span>
                              {hit.entry.description ? (
                                <span className={styles.optionDesc}>
                                  {hit.entry.description}
                                </span>
                              ) : null}
                            </span>
                            <span className={styles.optionKind}>
                              {hit.entry.kind}
                            </span>
                          </button>
                          {/* Nút Lưu là sibling (không nest trong option button)
                              để giữ semantics combobox; navigation giữ nguyên. */}
                          {option.savedKey ? (
                            <SaveButton
                              savedKey={option.savedKey}
                              label={option.title}
                              className={styles.optionSave}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className={styles.empty} role="status">
              <strong>Không tìm thấy kết quả phù hợp.</strong>
              <span>
                Thử từ khoá ngắn hơn, hoặc mở một trong các hub dưới đây.
              </span>
              <div className={styles.links}>
                {hubSuggestions.map((hub) => (
                  <Link
                    key={hub.id}
                    href={hub.href}
                    prefetch={false}
                    onClick={onClose}
                  >
                    {hub.hub}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className={styles.foot}>
          <span className={styles.kbd}>
            <kbd>↑</kbd>
            <kbd>↓</kbd>
            <span>chọn</span>
            <kbd>Enter</kbd>
            <span>mở</span>
            <kbd>Esc</kbd>
            <span>đóng</span>
          </span>
          <div className={styles.links}>
            <Link href="/#hubs" prefetch={false} onClick={onClose}>
              Xem tất cả hub
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
