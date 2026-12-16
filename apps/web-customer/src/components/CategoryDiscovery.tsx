import { coverGradient, formatNumber, PosterImage } from '@nexaticket/ui';
import Link from 'next/link';
import styles from './category-discovery.module.css';

export interface DiscoveryCategory {
  /** Mã thể loại trên URL (`/events?category=…`). */
  value: string;
  /** Nhãn dùng chung của thể loại — chỉ dùng khi không có bản biên tập riêng bên dưới. */
  label: string;
  /** Số sự kiện đang bán; `null` khi lượt đếm hỏng — thẻ vẫn hiện, chỉ bỏ con số. */
  count: number | null;
  /** Poster của một sự kiện thật trong thể loại này. Không có thì nền màu thay. */
  imageUrl: string | null;
}

/**
 * Lời biên tập cho từng thể loại. Đây là chữ của riêng khối này (tên dài, nhãn ngắn, mô tả), không
 * thay `EVENT_CATEGORIES` — nhãn ngắn "Ca nhạc", "Hội thảo" vẫn dùng ở chip lọc và thẻ sự kiện.
 */
const COPY: Record<string, { tag: string; title: string; blurb: string }> = {
  'nhac-song': {
    tag: 'Âm nhạc',
    title: 'Âm nhạc & Concert',
    blurb: 'Đêm nhạc, liveshow, lễ hội âm nhạc.',
  },
  'san-khau': {
    tag: 'Sân khấu',
    title: 'Sân khấu & Nghệ thuật',
    blurb: 'Kịch, nhạc kịch, ballet, hài độc thoại.',
  },
  'the-thao': {
    tag: 'Thể thao',
    title: 'Thể thao',
    blurb: 'Giải đấu, chạy bộ, các trận đấu đỉnh cao.',
  },
  'hoi-thao': {
    tag: 'Hội thảo',
    title: 'Hội thảo & Workshop',
    blurb: 'Học hỏi, sáng tạo, kết nối.',
  },
  khac: {
    tag: 'Khác',
    title: 'Trải nghiệm khác',
    blurb: 'Triển lãm, lễ hội, trải nghiệm độc đáo.',
  },
};

/**
 * "Khám phá theo thể loại" — concept CINEMATIC DISCOVERY.
 *
 * Một dải sáng chen giữa trang tối: đổi nền là cách ngắt nhịp, không cần thêm đường kẻ. Thẻ là ảnh
 * poster thật của một sự kiện trong thể loại, phủ lớp tối từ dưới lên để chữ trắng đọc được trên
 * mọi ảnh. Bố cục bất đối xứng theo thứ tự hiển thị:
 *
 *   ┌──────────── 7 ────────────┐┌──────── 5 ────────┐
 *   │ 01  (480px)               ││ 02  (232px)       │
 *   │                           │├───────────────────┤
 *   │                           ││ 03  (232px)       │
 *   └───────────────────────────┘└───────────────────┘
 *   ┌────────── 6 ──────────┐┌────────── 6 ──────────┐
 *   │ 04  (220px)           ││ 05  (220px)           │
 *   └───────────────────────┘└───────────────────────┘
 *
 * Số thẻ thay đổi theo dữ liệu (thể loại không còn sự kiện thì bị bỏ), nên lưới đọc `data-count`
 * để lấp chỗ trống thay vì để hở một ô.
 *
 * Server component: chữ, link và số liệu nằm sẵn trong HTML; chỉ `PosterImage` chạy ở trình duyệt
 * để tự gỡ ảnh hỏng.
 */
export function CategoryDiscovery({
  id,
  categories,
}: {
  id: string;
  categories: DiscoveryCategory[];
}) {
  return (
    <section className={styles.band} aria-labelledby={id}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div className={styles.headText}>
            <p className={styles.eyebrow}>NEXA / DISCOVER</p>
            <h2 id={id} className={styles.title}>
              Một thế giới trải nghiệm.
            </h2>
            <p className={styles.subtitle}>
              Khám phá những sự kiện khiến mỗi khoảnh khắc trở nên đáng nhớ.
            </p>
          </div>
          <Link className={styles.seeAll} href="/events">
            <span className={styles.seeAllText}>Xem tất cả sự kiện</span>
            <span className={styles.seeAllArrow} aria-hidden="true">
              →
            </span>
          </Link>
        </header>

        <ul className={styles.grid} data-count={categories.length}>
          {categories.map((category, index) => (
            <li key={category.value} className={styles.cell} data-slot={Math.min(index + 1, 4)}>
              <DiscoveryCard category={category} index={index} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function DiscoveryCard({ category, index }: { category: DiscoveryCategory; index: number }) {
  const copy = COPY[category.value] ?? {
    tag: category.label,
    title: category.label,
    blurb: '',
  };
  const number = String(index + 1).padStart(2, '0');

  return (
    <Link className={styles.card} href={`/events?category=${category.value}`}>
      {/* Nền màu là phương án dự phòng khi thể loại chưa có poster hoặc ảnh không tải được. */}
      <span className={styles.media} style={{ background: coverGradient(category.value) }}>
        <PosterImage src={category.imageUrl} alt="" decorative className={styles.image} />
      </span>
      <span className={styles.overlay} aria-hidden="true" />

      <span className={styles.content}>
        {/* Số thứ tự là trang trí thị giác; trình đọc màn hình đọc tên thể loại ngay bên dưới. */}
        <span className={styles.index} aria-hidden="true">
          {number} / {copy.tag}
        </span>
        <span className={styles.name}>{copy.title}</span>
        {copy.blurb ? <span className={styles.blurb}>{copy.blurb}</span> : null}
        <span className={styles.foot}>
          <span className={styles.count}>
            {category.count === null ? 'Xem sự kiện' : `${formatNumber(category.count)} sự kiện`}
          </span>
          <span className={styles.arrow} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 18 18">
              <path
                d="M3.5 9h10.5M10 4.5L14.5 9 10 13.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </span>
      </span>
    </Link>
  );
}
