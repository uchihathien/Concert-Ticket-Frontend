/**
 * Mở khung chat hỗ trợ từ một trang khác, kèm ngữ cảnh sự kiện.
 *
 * Khung chat sống trong `SupportLauncher` (một lần cho cả trang), còn nút "Hỏi trợ lý" nằm sâu trong
 * trang sự kiện — hai nơi không chung cây component. Một sự kiện trình duyệt nối hai đầu mà không phải
 * kéo một context React qua cả layout chỉ cho một nút.
 */
export const ASK_SUPPORT_EVENT = 'nexaticket:ask-support';

export interface AskSupportContext {
  eventSlug: string;
  eventTitle: string;
  /**
   * `page`: khách mở bằng nút nổi "Hỗ trợ" khi đang xem trang sự kiện. Không điền sẵn ô nhập (khách
   * có thể hỏi chuyện khác), nhưng câu gửi đi không nhắc tên sự kiện thì được gắn tên vào — "vở này
   * giá bao nhiêu" mới có nghĩa với trợ lý. Bỏ trống: nút "Hỏi trợ lý về sự kiện này", điền sẵn.
   */
  source?: 'page';
}

/** Sự kiện của trang đang mở, nếu đó là trang sự kiện. Xem `PageEventRegistrar`. */
let pageEvent: AskSupportContext | null = null;

export function setPageEvent(context: AskSupportContext | null): void {
  pageEvent = context;
}

export function getPageEvent(): AskSupportContext | null {
  return pageEvent ? { ...pageEvent, source: 'page' } : null;
}

/**
 * Gắn tên sự kiện vào câu hỏi khi câu chưa nhắc tới nó (so không dấu, không phân biệt hoa thường).
 */
export function withEventMention(message: string, context: AskSupportContext | null): string {
  if (!context) return message;
  const fold = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase();
  if (fold(message).includes(fold(context.eventTitle))) return message;
  return `Về sự kiện "${context.eventTitle}": ${message}`;
}

export function askSupportAbout(context: AskSupportContext): void {
  window.dispatchEvent(new CustomEvent<AskSupportContext>(ASK_SUPPORT_EVENT, { detail: context }));
}

/**
 * Mở khung chat KHÔNG kèm sự kiện nào — lối vào chung, ví dụ thẻ "Trợ lý AI" ở trang chủ.
 *
 * Cùng một sự kiện trình duyệt với `askSupportAbout`, chỉ khác `detail` là `null`: bên nghe mở
 * khung và xoá ngữ cảnh cũ, để trợ lý không trả lời theo sự kiện khách vừa xem ở trang trước.
 */
export function openSupportChat(): void {
  window.dispatchEvent(
    new CustomEvent<AskSupportContext | null>(ASK_SUPPORT_EVENT, { detail: null }),
  );
}
