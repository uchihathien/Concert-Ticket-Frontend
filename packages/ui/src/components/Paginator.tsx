'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { cx } from '../cx';
import { formatNumber } from '../format';
import styles from './paginator.module.css';

/** Một ô trong dãy số trang: số trang (tính từ 0) hoặc dấu "…". */
export type PageSlot = number | 'gap';

/**
 * Dãy số trang hiển thị: luôn có trang đầu, trang cuối, trang hiện tại và hai trang kề; phần bị
 * lược thay bằng "…". Tổng ≤ 7 trang thì hiện đủ. Độ dài dãy cố định (7 ô) khi nhiều trang, để
 * bấm sang trang khác thì các nút không nhảy chỗ dưới con trỏ.
 */
export function pageSlots(page: number, pageCount: number): PageSlot[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i);
  const last = pageCount - 1;
  if (page <= 3) return [0, 1, 2, 3, 4, 'gap', last];
  if (page >= last - 3) return [0, 'gap', last - 4, last - 3, last - 2, last - 1, last];
  return [0, 'gap', page - 1, page, page + 1, 'gap', last];
}

export interface PaginatorLinkProps {
  href: string;
  className: string;
  children: ReactNode;
  'aria-label'?: string;
  'aria-current'?: 'page';
}

export interface PaginatorProps {
  /** Trang hiện tại, tính từ 0. */
  page: number;
  pageSize: number;
  /** Tổng số bản ghi khớp bộ lọc (không phải số dòng của trang này). */
  total: number;
  /** Danh từ đếm, ví dụ "sự kiện" → "Hiển thị 1–10 / 150 sự kiện". */
  noun?: string;
  /** Các lựa chọn số dòng mỗi trang; bỏ trống thì không hiện ô chọn. */
  pageSizeOptions?: readonly number[];
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  /**
   * Chế độ liên kết: mỗi nút trang là một đường dẫn thật (trang danh sách render ở server, khách vào
   * từ Google). Có `hrefFor` thì `onPageChange` không dùng.
   */
  hrefFor?: (page: number) => string;
  /** Cách dựng thẻ liên kết, ví dụ `next/link`. Mặc định là `<a>`. */
  renderLink?: (props: PaginatorLinkProps) => ReactNode;
  className?: string;
}

const defaultLink = ({ children, ...props }: PaginatorLinkProps) => <a {...props}>{children}</a>;

/**
 * Phân trang có số trang: "Hiển thị 1–10 / 150 sự kiện", ô chọn số dòng mỗi trang, và dãy nút
 * ‹ 1 2 3 4 5 … 15 › cùng kích thước, căn giữa.
 *
 * Chỉ dùng khi biết TỔNG số bản ghi. Danh sách mà backend không trả tổng thì không suy ra được số
 * trang — ở đó dùng `Pagination` (trước/sau).
 */
export function Paginator({
  page,
  pageSize,
  total,
  noun = 'bản ghi',
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
  hrefFor,
  renderLink = defaultLink,
  className,
}: PaginatorProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(0, page), pageCount - 1);
  const first = total === 0 ? 0 : current * pageSize + 1;
  const last = Math.min(total, (current + 1) * pageSize);

  const control = (
    target: number,
    content: ReactNode,
    label: string,
    key: string,
    numbered = false,
  ) => {
    const disabled = target < 0 || target >= pageCount;
    const active = numbered && target === current;
    const className = cx(styles.button, active && styles.active);
    if (disabled) {
      return (
        <span key={key} className={cx(styles.button, styles.disabled)} aria-hidden="true">
          {content}
        </span>
      );
    }
    if (hrefFor) {
      return (
        <span key={key} className={styles.slot}>
          {renderLink({
            href: hrefFor(target),
            className,
            children: content,
            'aria-label': label,
            'aria-current': active ? 'page' : undefined,
          })}
        </span>
      );
    }
    return (
      <button
        key={key}
        type="button"
        className={className}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        onClick={() => onPageChange?.(target)}
      >
        {content}
      </button>
    );
  };

  return (
    <div className={cx(styles.root, className)}>
      <div className={styles.summary}>
        <span className={styles.range} aria-live="polite">
          {total === 0
            ? `Không có ${noun} nào`
            : `Hiển thị ${formatNumber(first)}–${formatNumber(last)} / ${formatNumber(total)} ${noun}`}
          {pageCount > 1 ? ` · ${formatNumber(pageCount)} trang` : null}
        </span>
        {pageSizeOptions && pageSizeOptions.length > 0 && onPageSizeChange ? (
          <label className={styles.size}>
            <span className={styles.srOnly}>Số dòng mỗi trang</span>
            <select
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size} / trang
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {pageCount > 1 ? (
        <nav className={styles.pages} aria-label="Phân trang">
          {control(current - 1, <span aria-hidden="true">‹</span>, 'Trang trước', 'prev')}
          {pageSlots(current, pageCount).map((slot, index) =>
            slot === 'gap' ? (
              <span
                key={`gap-${index}`}
                className={cx(styles.button, styles.gap)}
                aria-hidden="true"
              >
                …
              </span>
            ) : (
              control(slot, slot + 1, `Trang ${slot + 1}`, `p-${slot}`, true)
            ),
          )}
          {control(current + 1, <span aria-hidden="true">›</span>, 'Trang sau', 'next')}
        </nav>
      ) : null}
    </div>
  );
}

/**
 * Phân trang tại chỗ cho một mảng đã có đủ (lọc và sắp xếp xong): cắt trang, giữ cỡ trang, và về
 * trang đầu khi bộ lọc đổi (`resetKey`) — nếu không, đang ở trang 7 mà lọc còn 3 dòng thì bảng
 * trống trơn.
 */
export function usePagedRows<T>(
  rows: readonly T[],
  { defaultPageSize = 10, resetKey }: { defaultPageSize?: number; resetKey?: unknown } = {},
) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const key = JSON.stringify(resetKey ?? null);
  useEffect(() => {
    setPage(0);
  }, [key]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  // Danh sách co lại (xoá dòng, dữ liệu tải lại) thì kéo về trang cuối còn tồn tại.
  const current = Math.min(page, pageCount - 1);
  const pageRows = useMemo(
    () => rows.slice(current * pageSize, (current + 1) * pageSize),
    [rows, current, pageSize],
  );

  return {
    pageRows,
    paginator: {
      page: current,
      pageSize,
      total: rows.length,
      onPageChange: setPage,
      onPageSizeChange: (size: number) => {
        setPageSize(size);
        setPage(0);
      },
    } satisfies Pick<
      PaginatorProps,
      'page' | 'pageSize' | 'total' | 'onPageChange' | 'onPageSizeChange'
    >,
  };
}

/** Lựa chọn số dòng mỗi trang dùng chung cho các bảng quản trị. */
export const ADMIN_PAGE_SIZES = [10, 20, 50] as const;
