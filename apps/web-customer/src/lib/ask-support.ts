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
