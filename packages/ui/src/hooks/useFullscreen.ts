'use client';

import { useCallback, useEffect, useState, type RefObject } from 'react';

/**
 * Bật/tắt toàn màn hình cho MỘT phần tử (không phải cả trang).
 *
 * Trạng thái đọc lại từ `fullscreenchange` chứ không tự lật cờ: người dùng thoát bằng phím Esc hay
 * cử chỉ của trình duyệt thì không đi qua nút của mình, và một cờ tự lật sẽ kẹt ở "đang toàn màn
 * hình" trong khi trang đã thu về.
 *
 * `supported` = false trên trình duyệt không có Fullscreen API (Safari iPhone cho phần tử không phải
 * video). Nơi dùng ẩn nút thay vì hiện một nút bấm không làm gì.
 */
export function useFullscreen<T extends HTMLElement>(ref: RefObject<T | null>) {
  const [active, setActive] = useState(false);
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    // Đọc sau khi mount: lúc render phía server không có `document`, và đọc ngay lúc render sẽ cho
    // hai kết quả khác nhau giữa server và client — đúng kiểu lỗi hydration.
    setSupported(typeof document !== 'undefined' && document.fullscreenEnabled === true);
    const onChange = () => setActive(document.fullscreenElement === ref.current && ref.current !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [ref]);

  const toggle = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void element.requestFullscreen().catch(() => {});
    }
  }, [ref]);

  return { active, supported, toggle };
}
