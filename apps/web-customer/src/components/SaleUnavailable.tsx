import {
  Badge,
  SALE_STATUS_LABEL,
  SALE_STATUS_TONE,
  formatDate,
  formatTime,
  saleStatusMessage,
  type SaleStatus,
  type SaleWindow,
} from '@nexaticket/ui';
import Link from 'next/link';
import styles from './sale-unavailable.module.css';

/**
 * Khối thay cho trang chọn chỗ khi suất không còn mua được — mở thẳng link cũ, link chia sẻ, hoặc
 * suất vừa đóng bán trong lúc khách đang chọn vé.
 *
 * Nói rõ lý do và đưa đường quay về trang sự kiện, nơi có thể còn suất khác đang bán. Không có nút
 * nào dẫn tới thanh toán: lượt giữ chỗ mới sẽ bị inventory từ chối (`SALES_CLOSED`).
 */
export function SaleUnavailable({
  status,
  session,
  eventSlug,
}: {
  status: SaleStatus;
  session?: SaleWindow;
  eventSlug: string;
}) {
  const message =
    saleStatusMessage(status, session, (iso) => `${formatDate(iso)} · ${formatTime(iso)}`) ??
    'Suất diễn này hiện không nhận đặt vé.';
  return (
    <section className={styles.box} role="status" aria-live="polite" data-sale-status={status}>
      <Badge tone={SALE_STATUS_TONE[status]}>{SALE_STATUS_LABEL[status]}</Badge>
      <p className={styles.message}>{message}</p>
      <p className={styles.hint}>
        Vé bạn đã giữ hoặc đã thanh toán trước đó không bị ảnh hưởng — xem trong{' '}
        <Link href="/me/orders">Đơn hàng của tôi</Link>.
      </p>
      <div className={styles.actions}>
        <Link className={styles.primary} href={`/events/${eventSlug}`}>
          Quay lại trang sự kiện
        </Link>
        <Link className={styles.secondary} href="/events">
          Xem sự kiện khác
        </Link>
      </div>
    </section>
  );
}
