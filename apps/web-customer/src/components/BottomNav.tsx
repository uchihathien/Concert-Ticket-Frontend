'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './site.module.css';

const ITEMS = [
  { href: '/', label: 'Khám phá' },
  { href: '/me/tickets', label: 'Vé của tôi' },
  { href: '/account', label: 'Tài khoản' },
];

/**
 * Bottom nav mobile — ba việc người dùng thật sự làm (ui-direction.md §4).
 *
 * Màn chọn chỗ (C-SEATS) phải ẩn thanh này: ở đó mỗi pixel chiều cao là một hàng ghế, và một
 * thanh cố định 56px đè lên vùng chạm là nguồn bấm nhầm. Ở đó khung tóm tắt + nút "Giữ chỗ" đã
 * dính đáy, nên thanh này chỉ chồng thêm một lớp nữa lên đúng vùng khách cần bấm. Trang chi tiết
 * sự kiện ẩn vì cùng lý do (thanh mua vé dính đáy); header vẫn còn đường về trang chủ.
 */
export function BottomNav() {
  const pathname = usePathname();

  if (pathname.startsWith('/booking/')) return null;
  // Trang chi tiết sự kiện cũng vậy: nó có thanh "Từ … · Mua vé ngay" dính đáy. Chồng thêm thanh
  // này lên trên là hai lớp cố định (~125px) cộng nút chat — màn 390px mất gần 1/5 chiều cao.
  if (/^\/events\/[^/]+$/.test(pathname)) return null;

  return (
    // Thanh điều hướng là một phần của khung site, nên theo tông Framer như header/footer.
    <nav className={styles.bottomNav} aria-label="Điều hướng chính" data-theme="framer">
      {ITEMS.map((item) => {
        const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={
              active ? `${styles.bottomLink} ${styles.bottomLinkActive}` : styles.bottomLink
            }
            aria-current={active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
