'use client';

import type { ReactNode } from 'react';
import { openSupportChat } from '@/lib/ask-support';

/**
 * Nút mở khung chat trợ lý từ một server component (thẻ "Trợ lý AI" ở trang chủ).
 *
 * Tách riêng chỉ vì cần `onClick`: cả trang chủ là server component có ISR, không đáng biến nó
 * thành client component chỉ để gắn một trình xử lý bấm.
 */
export function OpenAssistantButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" className={className} onClick={() => openSupportChat()}>
      {children}
    </button>
  );
}
