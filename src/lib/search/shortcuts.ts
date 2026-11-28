/**
 * Keyboard shortcuts của ô tìm kiếm toàn nền tảng (thuần, testable).
 *
 * Quy ước:
 * - Ctrl/Cmd+K luôn mở tìm kiếm, TRỪ khi con trỏ đang ở vùng nhập liệu
 *   (input/textarea/select/contenteditable) để không cướp phím của trình duyệt.
 * - "/" mở tìm kiếm khi không có modifier và không ở vùng nhập liệu.
 */

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Target tối thiểu để nhận diện vùng nhập liệu; nhận cả DOM element thật. */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as {
    isContentEditable?: unknown;
    tagName?: unknown;
  };
  if (element.isContentEditable === true) return true;
  const tag = element.tagName;
  return typeof tag === "string" && EDITABLE_TAGS.has(tag.toUpperCase());
}

export type SearchShortcutEvent = {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  defaultPrevented?: boolean;
  target?: unknown;
};

export type DialogEscapeEvent = {
  key?: string;
  isComposing?: boolean;
  keyCode?: number;
  defaultPrevented?: boolean;
};

/**
 * Escape "trơn" dùng để đóng dialog: bỏ qua sự kiện đã bị handler khác
 * `preventDefault` (để không đóng khi consumer đã xử lý phím) và bỏ qua IME.
 */
export function isDialogEscape(event: DialogEscapeEvent): boolean {
  if (event.defaultPrevented) return false;
  if (event.isComposing || event.keyCode === 229) return false;
  return event.key === "Escape";
}

/** Trả "open" khi sự kiện phím phải mở dialog tìm kiếm, ngược lại null. */
export function searchShortcutFor(
  event: SearchShortcutEvent,
): "open" | null {
  if (event.defaultPrevented) return null;
  if (event.isComposing || event.keyCode === 229) return null;

  const editable = isEditableTarget(event.target);
  const withModifier = event.metaKey === true || event.ctrlKey === true;

  if (withModifier && event.key.toLowerCase() === "k" && !editable) {
    return "open";
  }
  if (
    !withModifier &&
    event.altKey !== true &&
    event.key === "/" &&
    !editable
  ) {
    return "open";
  }
  return null;
}
