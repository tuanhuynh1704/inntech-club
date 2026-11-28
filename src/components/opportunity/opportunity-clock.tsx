"use client";

import { useEffect, useState } from "react";

import type { CalendarItem } from "@/lib/calendar/calendar-items";
import {
  deriveState,
  formatVnLabel,
  nextBoundary,
  sortKey,
} from "@/lib/calendar/opportunity-time";

import styles from "./opportunity-clock.module.css";

type OpportunityClockProps = {
  initialNow: number;
  items: CalendarItem[];
};

/* Đồng hồ chỉ cần nhảy khi có mốc trạng thái đổi, tối đa mỗi phút. */
const MAX_TICK_MS = 60_000;
const MIN_TICK_MS = 1_000;

function tickDelay(items: CalendarItem[], now: number): number {
  let nearest: number | null = null;
  for (const item of items) {
    const boundary = nextBoundary(item.calDate, now);
    if (boundary !== null && (nearest === null || boundary < nearest)) {
      nearest = boundary;
    }
  }
  if (nearest === null) return MAX_TICK_MS;
  return Math.min(Math.max(nearest - now, MIN_TICK_MS), MAX_TICK_MS);
}

export default function OpportunityClock({
  initialNow,
  items,
}: OpportunityClockProps) {
  const [now, setNow] = useState(initialNow);

  useEffect(() => {
    let timer = 0;

    const schedule = () => {
      timer = window.setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, tickDelay(items, Date.now()));
    };
    schedule();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [items]);

  const visible = items
    .map((item) => ({ item, state: deriveState(item.calDate, now) }))
    .filter(
      (entry): entry is { item: CalendarItem; state: "upcoming" | "ongoing" } =>
        entry.state === "upcoming" || entry.state === "ongoing",
    )
    .sort(
      (a, b) =>
        sortKey(a.item.calDate) - sortKey(b.item.calDate) ||
        a.item.id.localeCompare(b.item.id),
    );

  if (visible.length === 0) {
    return (
      <div className={styles.empty} role="status">
        <strong>Chưa có mốc thời gian sắp diễn ra.</strong>
        <p>
          Các mốc đã công bố nằm trong{" "}
          <a href="#su-kien">dòng thời gian sự kiện</a>. Theo dõi fanpage để
          nhận thông báo chính thức.
        </p>
      </div>
    );
  }

  return (
    <ul className={styles.list}>
      {visible.map(({ item, state }) => (
        <li key={item.id} className={styles.row}>
          <div className={styles.time}>
            <span className={styles.label}>
              {formatVnLabel(item.calDate)}
            </span>
            <span className={styles.state}>
              {state === "ongoing" ? "Đang diễn ra" : "Sắp diễn ra"}
            </span>
          </div>
          <div className={styles.body}>
            {item.href ? (
              <a
                className={styles.title}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {item.title}
              </a>
            ) : (
              <span className={styles.title}>{item.title}</span>
            )}
            <span className={styles.category}>{item.category}</span>
          </div>
          <a
            className={styles.ics}
            href={`/opportunities.ics?event=${encodeURIComponent(item.id)}`}
          >
            Thêm vào lịch (.ics)
          </a>
        </li>
      ))}
    </ul>
  );
}
