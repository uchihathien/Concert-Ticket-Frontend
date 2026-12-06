'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '../cx';
import styles from './catalog.module.css';

export interface CarouselRowProps {
  title: string;
  /** "Xem tất cả" dẫn tới trang lọc đầy đủ — bắt buộc theo ui-direction.md §9. */
  seeAllHref?: string;
  seeAllLabel?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Dải sự kiện cuộn ngang, có nút mũi tên trái/phải.
 *
 * Bản trước cố ý không có mũi tên, và khách dùng chuột không bàn rê không biết dải này cuộn được.
 * Nút ở đây là `<button>` thật nằm trên hàng tiêu đề — không đè lên thẻ — nên không ăn mất tiêu
 * điểm của thẻ nào; trên màn cảm ứng chúng ẩn đi (CSS `hover: none`) vì vuốt đã là cử chỉ tự nhiên.
 * Mỗi nút tự khoá khi đã chạm đầu/cuối dải, và cả cụm ẩn khi dải không đủ dài để cuộn.
 */
export function CarouselRow({
  title,
  seeAllHref,
  seeAllLabel = 'Xem tất cả',
  children,
  className,
}: CarouselRowProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    setEdges({ start: track.scrollLeft <= 1, end: track.scrollLeft >= max - 1 });
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    measure();
    track.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(track);
    return () => {
      track.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [measure]);

  function scrollByPage(direction: 1 | -1) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: direction * track.clientWidth * 0.85, behavior: 'smooth' });
  }

  const scrollable = !(edges.start && edges.end);

  return (
    <section className={cx(styles.row, className)} aria-label={title}>
      <div className={styles.rowHead}>
        <h2 className={styles.rowTitle}>{title}</h2>
        <div className={styles.rowActions}>
          {scrollable ? (
            <div className={styles.rowArrows}>
              <button
                type="button"
                className={styles.rowArrow}
                onClick={() => scrollByPage(-1)}
                disabled={edges.start}
                aria-label={`Cuộn ${title} sang trái`}
              >
                ‹
              </button>
              <button
                type="button"
                className={styles.rowArrow}
                onClick={() => scrollByPage(1)}
                disabled={edges.end}
                aria-label={`Cuộn ${title} sang phải`}
              >
                ›
              </button>
            </div>
          ) : null}
          {seeAllHref ? (
            <Link href={seeAllHref} className={styles.rowLink}>
              {seeAllLabel}
            </Link>
          ) : null}
        </div>
      </div>
      <div ref={trackRef} className={styles.track}>
        {children}
      </div>
    </section>
  );
}
