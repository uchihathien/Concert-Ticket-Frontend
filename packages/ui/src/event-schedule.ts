import { formatDate } from './format';

/**
 * Nhãn ngày trên thẻ sự kiện, từ hai trường của thẻ danh sách (`nextSessionAt`, `sessionCount`).
 *
 * - Chưa có suất nào: "Chưa có suất".
 * - Có suất nhưng không còn suất nào sắp tới: "Đã diễn ra" — trước đây hiện "Chưa có suất", nói
 *   sai về một sự kiện đã diễn xong.
 * - Nhiều suất: ngày suất gần nhất kèm "nhiều suất", để khách biết còn ngày khác ngoài ngày in trên
 *   thẻ. Không in số suất: `sessionCount` đếm cả suất đã qua.
 */
export function eventScheduleLabel(event: {
  nextSessionAt?: string | null;
  sessionCount?: number | null;
}): string {
  const count = event.sessionCount ?? 0;
  if (!event.nextSessionAt) return count > 0 ? 'Đã diễn ra' : 'Chưa có suất';
  const date = formatDate(event.nextSessionAt);
  return count > 1 ? `${date} · nhiều suất` : date;
}
