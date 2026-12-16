'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import styles from './sidebar.module.css';

export interface FilterPanelProps {
  /** Số bộ lọc trong khối đang bật — hiện thành badge cạnh tiêu đề. */
  activeCount: number;
  /** Có thì hiện link "Xoá tất cả". */
  clearHref?: string;
  children: ReactNode;
}

/**
 * Phần vỏ bật/tắt của cột lọc.
 *
 * Chỉ màn hẹp mới thu gọn: trên desktop nút bật/tắt bị ẩn bằng CSS và các nhóm lọc luôn hiện.
 * Mặc định thu gọn để người dùng thấy sự kiện ngay, không phải cuộn qua ba hàng chip.
 *
 * Phần ruột (các nhóm link) vẫn do server component dựng; component này chỉ giữ một cờ mở/đóng.
 * Chọn một bộ lọc là điều hướng mềm, React giữ nguyên state nên khối vẫn mở để chọn tiếp.
 */
export function FilterPanel({ activeCount, clearHref, children }: FilterPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();

  return (
    <>
      <div className={styles.head}>
        <h2 className={styles.heading}>
          <span className={styles.headingLabel}>Bộ lọc</span>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={expanded}
            aria-controls={bodyId}
            onClick={() => setExpanded((value) => !value)}
          >
            Bộ lọc
            {activeCount > 0 ? (
              <>
                <span className={styles.badge} aria-hidden="true">
                  {activeCount}
                </span>
                <span className={styles.srOnly}>, {activeCount} đang chọn</span>
              </>
            ) : null}
            <svg
              className={styles.chevron}
              width="16"
              height="16"
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <path
                d="M4 6l4 4 4-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </h2>
        {clearHref ? (
          <Link className={styles.clear} href={clearHref}>
            Xoá tất cả
          </Link>
        ) : null}
      </div>

      <div id={bodyId} className={styles.body} data-expanded={expanded}>
        {children}
      </div>
    </>
  );
}
