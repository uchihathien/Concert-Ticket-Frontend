'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react';
import { EVENT_CATEGORIES } from '@nexaticket/ui';
import { cityLabel } from '@/lib/city-label';
import styles from './site.module.css';
import { useBodyScrollLock, useSheetDrag } from './useBottomSheet';

export interface MobileMenuProps {
  cities: string[];
  organizerUrl: string;
}

/** Từ ngần này thành phố trở lên mới hiện ô tìm nhanh — ít hơn thì nhìn lướt còn nhanh hơn gõ. */
export const CITY_SEARCH_MIN = 8;

/** "Đà Nẵng" khớp với "da nang": người dùng gõ trên điện thoại thường không bỏ dấu. */
function fold(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd');
}

/**
 * Menu hamburger cho màn hẹp, dạng drawer trượt ra từ bên trái — cùng phía với nút hamburger,
 * nên menu mở ra ngay dưới ngón tay vừa bấm.
 *
 * Dựng trên `<dialog>` thật: bẫy focus, phím Esc và việc làm trơ phần nền đều do trình duyệt lo.
 * Một `<div>` có `position: fixed` trông giống hệt nhưng người dùng bàn phím sẽ tab ra sau lưng
 * lớp phủ mà không biết mình đang ở đâu.
 *
 * Đóng bằng: vuốt sang trái (xem `useSheetDrag`), nút X, bấm nền, phím Esc, hoặc bấm một link.
 * Đóng khi bấm link chứ không chỉ khi đường dẫn đổi: đi từ /events?city=A sang /events?city=B
 * giữ nguyên pathname, và trước đây menu cứ thế nằm che màn.
 */
export function MobileMenu({ cities, organizerUrl }: MobileMenuProps) {
  const [open, setOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const titleId = useId();

  const { dismiss } = useSheetDrag({
    open,
    sheetRef: dialogRef,
    scrollRef,
    onClose: () => setOpen(false),
    direction: 'left',
  });
  useBodyScrollLock(open);

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;

    if (open && !element.open) {
      if (typeof element.showModal === 'function') element.showModal();
      else element.open = true;
      // Mở lại thì danh sách bắt đầu từ đầu, không kẹt ở chỗ lần trước cuộn tới.
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    } else if (!open && element.open) {
      if (typeof element.close === 'function') element.close();
      else element.open = false;
    }
    if (!open) setCityQuery('');
  }, [open]);

  // Esc: chặn việc trình duyệt tự đóng để đi qua cùng hoạt ảnh trượt xuống như các cách đóng khác.
  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    const cancel = (event: Event) => {
      event.preventDefault();
      dismiss();
    };
    element.addEventListener('cancel', cancel);
    return () => element.removeEventListener('cancel', cancel);
  }, [dismiss]);

  // Điều hướng xong thì đóng.
  useEffect(() => setOpen(false), [pathname]);

  const visibleCities = useMemo(() => {
    const query = fold(cityQuery.trim());
    // So trên cả tên gốc lẫn tên hiển thị: gõ "da nang" tìm được "Đà Nẵng" dù dữ liệu viết thế nào.
    return query
      ? cities.filter((city) => fold(city).includes(query) || fold(cityLabel(city)).includes(query))
      : cities;
  }, [cities, cityQuery]);

  // Bấm vào ::backdrop thì target là chính <dialog> (dialog không có padding, con lấp kín nó).
  const onDialogClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) {
      dismiss();
      return;
    }
    if ((event.target as Element).closest('a')) setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className={styles.burger}
        aria-label="Mở menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>

      <dialog
        ref={dialogRef}
        className={styles.drawer}
        aria-labelledby={titleId}
        onClick={onDialogClick}
      >
        <div className={styles.drawerHead}>
          <h2 id={titleId} className={styles.drawerTitle}>
            Menu
          </h2>
          <button
            type="button"
            className={styles.drawerClose}
            aria-label="Đóng menu"
            onClick={dismiss}
          >
            ×
          </button>
        </div>

        <div ref={scrollRef} className={styles.drawerBody} data-testid="drawer-body">
          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>Danh mục</h3>
            <nav className={styles.drawerChips} aria-label="Danh mục sự kiện">
              {EVENT_CATEGORIES.map((category) => (
                <Link
                  key={category.value}
                  className={styles.drawerChip}
                  href={`/events?category=${category.value}`}
                >
                  {category.label}
                </Link>
              ))}
            </nav>
          </section>

          {cities.length > 0 ? (
            <section className={styles.drawerSection}>
              <h3 className={styles.drawerSectionTitle}>Thành phố</h3>
              {cities.length >= CITY_SEARCH_MIN ? (
                <input
                  type="search"
                  className={styles.drawerSearch}
                  placeholder="Tìm thành phố"
                  aria-label="Tìm thành phố"
                  value={cityQuery}
                  onChange={(event) => setCityQuery(event.target.value)}
                />
              ) : null}
              <nav className={styles.drawerChips} aria-label="Thành phố">
                {visibleCities.map((city) => (
                  <Link
                    key={city}
                    className={styles.drawerChip}
                    href={`/events?city=${encodeURIComponent(city)}`}
                  >
                    {cityLabel(city)}
                  </Link>
                ))}
              </nav>
              {visibleCities.length === 0 ? (
                <p className={styles.drawerEmpty}>Không có thành phố nào khớp.</p>
              ) : null}
            </section>
          ) : null}

          <section className={styles.drawerSection}>
            <h3 className={styles.drawerSectionTitle}>Tài khoản</h3>
            <nav className={styles.drawerLinks} aria-label="Tài khoản">
              <Link href="/me/tickets">Vé của tôi</Link>
              <Link href="/me/orders">Đơn hàng của tôi</Link>
              <Link href="/me/saved">Sự kiện đã lưu</Link>
              <Link href="/account">Tài khoản</Link>
              <Link href="/support">Hỗ trợ</Link>
              <a href={organizerUrl}>Tạo sự kiện</a>
            </nav>
          </section>
        </div>
      </dialog>
    </>
  );
}
