"use client";

import { useSyncExternalStore } from "react";

import {
  getSavedServerSnapshot,
  getSavedSnapshot,
  subscribeSaved,
  type SavedSnapshot,
} from "./storage";

/**
 * Đọc danh sách đã lưu và tự cập nhật khi tab khác thay đổi (storage event).
 * Snapshot server luôn rỗng để SSR/hydration ổn định.
 */
export function useSaved(): SavedSnapshot {
  return useSyncExternalStore(
    subscribeSaved,
    getSavedSnapshot,
    getSavedServerSnapshot,
  );
}
