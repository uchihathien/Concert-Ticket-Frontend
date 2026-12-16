/** Cỡ trang của danh sách sự kiện: chia hết cho lưới 4, 3 và 2 cột — hàng cuối không bị lẻ. */
export const EVENT_PAGE_SIZES = [12, 24, 48] as const;
export const DEFAULT_EVENT_PAGE_SIZE = 24;

/** Cỡ trang từ URL; giá trị lạ (gõ tay, link cũ) về mặc định thay vì gửi bừa cho backend. */
export function eventPageSize(raw: string | undefined): number {
  const size = Number(raw);
  return (EVENT_PAGE_SIZES as readonly number[]).includes(size) ? size : DEFAULT_EVENT_PAGE_SIZE;
}
