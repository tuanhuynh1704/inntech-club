/**
 * Thời điểm request, đọc ở server. Tách khỏi thân component để React
 * Compiler không coi đây là hàm impure gọi trong render.
 */
export function requestNow(): number {
  return Date.now();
}
