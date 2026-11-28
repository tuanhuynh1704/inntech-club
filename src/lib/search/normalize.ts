/**
 * Chuẩn hoá tiếng Việt dùng chung cho search.
 * Pure: không đọc DOM, không phụ thuộc framework.
 */
export function normalizeVietnamese(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Tách truy vấn thành các token đã chuẩn hoá (AND matching). */
export function tokenizeVietnamese(value: string): string[] {
  const normalized = normalizeVietnamese(value);
  return normalized ? normalized.split(" ").filter(Boolean) : [];
}
