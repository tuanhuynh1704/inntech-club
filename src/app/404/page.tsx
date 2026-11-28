import { notFound } from "next/navigation";

/**
 * Cổng 404 công khai: /404 luôn gọi notFound() để trả về not-found.tsx.
 * Proxy không rewrite về đây vì notFound() trong một page tĩnh chỉ tạo ra
 * error shell rỗng; proxy trỏ về path không tồn tại để Next render not-found
 * trong root layout (đầy đủ header/footer).
 */
export default function NotFoundGatePage(): never {
  notFound();
}
