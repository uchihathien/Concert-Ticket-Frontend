'use client';

import { useEffect } from 'react';
import { setPageEvent } from '@/lib/ask-support';

/**
 * Báo cho nút chat nổi biết trang này là của sự kiện nào. Nút nổi nằm ở layout, không thấy dữ liệu
 * của trang; thiếu bước này thì "vở này giá bao nhiêu" tới trợ lý mà không có vở nào cả.
 */
export function PageEventRegistrar({
  eventSlug,
  eventTitle,
}: {
  eventSlug: string;
  eventTitle: string;
}) {
  useEffect(() => {
    setPageEvent({ eventSlug, eventTitle });
    return () => setPageEvent(null);
  }, [eventSlug, eventTitle]);
  return null;
}
