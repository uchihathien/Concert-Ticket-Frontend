'use client';

import { nextSaleBoundary, type SaleWindow } from '@nexaticket/ui';
import { useEffect, useState } from 'react';

/** `setTimeout` tràn số với độ trễ quá ~24,8 ngày và chạy NGAY; chia nhỏ để khỏi chạm trần. */
const MAX_TIMER_MS = 6 * 60 * 60_000;
/** Chờ quá mốc một chút: tính lại đúng mốc dễ rơi vào phía "chưa tới" vì sai số đồng hồ hẹn giờ. */
const SETTLE_MS = 500;

/**
 * "Bây giờ" để tính trạng thái bán vé, tự nhảy đúng lúc một suất đổi trạng thái (mở bán, sắp đóng,
 * đóng bán, bắt đầu diễn, kết thúc) — khách đang mở trang không phải tải lại mới thấy nút mua biến
 * mất.
 *
 * Lần dựng đầu dùng `renderedAt` (giờ server dựng trang) để HTML của server và lần hydrate đầu
 * giống hệt nhau; ngay sau đó mới chuyển sang đồng hồ trình duyệt. Đồng hồ máy khách chỉ quyết định
 * HIỂN THỊ — có lệch thì inventory-service vẫn từ chối giữ chỗ ngoài khung bán (`SALES_CLOSED`).
 *
 * Tab bị ẩn thì trình duyệt hãm hẹn giờ; quay lại tab là tính lại ngay.
 */
export function useSaleClock(sessions: readonly SaleWindow[], renderedAt: number): number {
  const [now, setNow] = useState(renderedAt);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = () => {
      const current = Date.now();
      setNow(current);
      const next = nextSaleBoundary(sessions, current);
      if (next === null) return;
      const delay = Math.min(Math.max(next - current + SETTLE_MS, SETTLE_MS), MAX_TIMER_MS);
      timer = setTimeout(schedule, delay);
    };

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (timer) clearTimeout(timer);
      schedule();
    };

    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [sessions]);

  return now;
}
