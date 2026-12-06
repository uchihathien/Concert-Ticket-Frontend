'use client';

import { useEffect } from 'react';

/**
 * Đưa trang về đầu khi mở.
 *
 * Từ trang sự kiện khách thường đã cuộn xuống khối "Thông tin vé" rồi mới bấm "Chọn chỗ". App Router
 * đôi khi giữ nguyên vị trí cuộn ấy khi trang đích đi qua `loading.tsx`, và trang chọn chỗ mở ra ở
 * lưng chừng — khách không thấy tên sự kiện, suất diễn và các bước. Có `#neo` trên URL thì tôn trọng
 * neo đó, không cuộn.
 */
export function ScrollToTop() {
  useEffect(() => {
    if (window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, []);
  return null;
}
