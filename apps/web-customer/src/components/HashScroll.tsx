'use client';

import { useEffect } from 'react';

/** Đợi tối đa chừng này cho phần nội dung chứa neo hiện ra (trang chi tiết stream sau `loading.tsx`). */
const WAIT_MS = 4000;

/**
 * Mở thẳng một link có neo (`/events/x#thong-tin-ve`) thì trình duyệt tìm neo ngay lúc tải, khi
 * nội dung trang còn đang stream sau màn `loading.tsx` — không thấy nên đứng yên ở đầu trang.
 * Component này đợi phần tử mang id đó xuất hiện rồi cuộn tới, một lần, khi vào trang.
 */
export function HashScroll() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;

    let frame = 0;
    const started = performance.now();
    const tryScroll = () => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ block: 'start' });
        return;
      }
      if (performance.now() - started < WAIT_MS) frame = requestAnimationFrame(tryScroll);
    };
    frame = requestAnimationFrame(tryScroll);
    return () => cancelAnimationFrame(frame);
  }, []);

  return null;
}
