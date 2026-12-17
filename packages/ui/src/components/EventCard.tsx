import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from './Badge';
import { PosterImage } from './PosterImage';
import { coverGradient } from '../cover';
import { cx } from '../cx';
import { formatVnd } from '../format';
import {
  SALE_STATUS_LABEL,
  SALE_STATUS_TONE,
  isPurchasable,
  type SaleStatus,
} from '../sale-status';
import styles from './catalog.module.css';

export interface EventCardProps {
  href: string;
  title: string;
  /** Suất gần nhất, đã định dạng sẵn ở nơi gọi (server component biết múi giờ). */
  dateLabel: string;
  /** Tỉnh/thành, không phải địa chỉ đầy đủ — thẻ chỉ có một dòng cho chỗ này. */
  venueLabel: string;
  /** Giá thấp nhất còn bán. `null` khi chưa mở bán. */
  fromPriceVnd: number | null;
  imageUrl?: string;
  /**
   * Khoá sinh ảnh bìa tạm khi chưa có `imageUrl`. Thường là `slug` của sự kiện.
   *
   * Truyền cùng một khoá ở mọi nơi hiện sự kiện đó — thẻ ở trang chủ, thẻ ở trang danh sách và
   * băng rôn ở trang chi tiết phải cùng màu, nếu không người dùng không nhận ra mình vừa bấm vào
   * cái gì.
   */
  coverSeed?: string;
  /**
   * Nhãn danh mục ("Nhạc sống", "Thể thao"…), góc trên bên trái poster.
   *
   * Tách khỏi `badge` vì hai thứ khác loại: danh mục luôn đúng và luôn có, còn `badge` chỉ xuất
   * hiện khi có tin đáng nói. Gộp chung thì một sự kiện sắp hết vé sẽ mất luôn nhãn danh mục.
   */
  tag?: ReactNode;
  /** "Sắp mở bán" / "Sắp hết vé". Chỉ một nhãn, và chỉ khi thật sự có ý nghĩa. */
  badge?: ReactNode;
  /**
   * Trạng thái bán (`eventSaleStatus` / `cardSaleStatus`). `null`/bỏ trống = không biết, thẻ không
   * đoán. Biết thì nhãn trạng thái hiện ở góc poster (khi không có `badge` riêng), và khi không
   * còn mua được thì dòng giá nói trạng thái thay vì mời "Từ …".
   */
  saleStatus?: SaleStatus | null;
  className?: string;
}

/**
 * Thẻ sự kiện — bốn dòng, thứ tự cố định (ui-direction.md §5).
 *
 * Cùng một component cho trang chủ và trang danh sách. Hai thẻ vẽ riêng là hai thẻ sẽ lệch nhau
 * sau vài lần sửa, và người dùng đọc chúng cạnh nhau nên lệch là thấy ngay.
 */
export function EventCard({
  href,
  title,
  dateLabel,
  venueLabel,
  fromPriceVnd,
  imageUrl,
  coverSeed,
  tag,
  badge,
  saleStatus,
  className,
}: EventCardProps) {
  const statusBadge =
    !badge && saleStatus && saleStatus !== 'NO_SESSIONS' ? (
      <Badge tone={SALE_STATUS_TONE[saleStatus]}>{SALE_STATUS_LABEL[saleStatus]}</Badge>
    ) : null;
  const unavailable = saleStatus ? !isPurchasable(saleStatus) : false;
  return (
    <Link href={href} className={cx(styles.card, className)}>
      <article>
        {/*
          Dải màu LUÔN được đặt, kể cả khi có ảnh. Trước đây nó chỉ xuất hiện khi `imageUrl` rỗng —
          nên một ảnh tải hỏng để lại ô đen. Giờ nó là nền thật sự: `PosterImage` tự gỡ mình khi
          ảnh không tải được, và dải màu của chính sự kiện lộ ra.
        */}
        <div className={styles.media} style={{ background: coverGradient(coverSeed ?? title) }}>
          {/* Alt mô tả chứ không rỗng: ảnh được công cụ tìm kiếm ảnh lập chỉ mục theo alt. */}
          <PosterImage src={imageUrl} alt={`Áp phích ${title}`} />
          {tag ? <span className={styles.tag}>{tag}</span> : null}
          {badge ? (
            <span className={styles.badge}>
              <Badge tone="accent">{badge}</Badge>
            </span>
          ) : statusBadge ? (
            <span className={styles.badge} data-sale-status={saleStatus}>
              {statusBadge}
            </span>
          ) : null}
        </div>
        <h3 className={styles.title}>{title}</h3>
        <p className={styles.meta}>
          {dateLabel} · {venueLabel}
        </p>
        <p className={styles.price} data-unavailable={unavailable ? 'true' : undefined}>
          {unavailable && saleStatus
            ? SALE_STATUS_LABEL[saleStatus]
            : fromPriceVnd === null
              ? 'Chưa mở bán'
              : `Từ ${formatVnd(fromPriceVnd)}`}
        </p>
      </article>
    </Link>
  );
}
