'use client';

import { fromPriceOf, type PublicSession } from '@nexaticket/ts-sdk';
import {
  Badge,
  Button,
  MoneyText,
  SALE_STATUS_LABEL,
  SALE_STATUS_TONE,
  eventSaleStatus,
  formatDate,
  formatDateLong,
  formatTime,
  isPurchasable,
  saleStatusMessage,
  sessionSaleStatus,
  type SaleWindow,
} from '@nexaticket/ui';
import Link from 'next/link';
import { useMemo } from 'react';
import { useSaleClock } from '@/lib/use-sale-clock';
import { TicketTiers } from './TicketTiers';
import styles from '../app/(site)/events/[slug]/detail.module.css';

/**
 * Phần "còn mua được không" của trang sự kiện — chạy ở trình duyệt.
 *
 * Trang sự kiện là ISR (dựng lại mỗi 2 phút) nên `Date.now()` ở server đứng yên trong HTML: nút
 * "Chọn chỗ" của một suất vừa đóng bán sẽ còn đó tới lần dựng sau, và còn mãi với khách để tab mở.
 * Tách phần này ra client để nó tự tính lại đúng mốc (`useSaleClock`); nội dung tĩnh (giới thiệu,
 * địa điểm, SEO) vẫn ở server.
 */

const toWindow = (session: PublicSession): SaleWindow => ({
  ...session,
  tierCount: session.tiers.length,
});

const formatOpen = (iso: string) => `${formatDate(iso)} · ${formatTime(iso)}`;

function useEventSale(sessions: PublicSession[], renderedAt: number) {
  const windows = useMemo(() => sessions.map(toWindow), [sessions]);
  const now = useSaleClock(windows, renderedAt);
  const status = eventSaleStatus(windows, now);
  const purchasable = sessions.filter((session) =>
    isPurchasable(sessionSaleStatus(toWindow(session), now)),
  );
  // Giá thấp nhất trong các suất CÒN BÁN: suất đã đóng không được kéo giá "từ" xuống.
  const prices = purchasable.map(fromPriceOf).filter((price): price is number => price !== null);
  const fromPrice = prices.length > 0 ? Math.min(...prices) : null;
  return { now, status, purchasable, fromPrice };
}

/** Nhãn trạng thái của cả sự kiện, cạnh nhãn thể loại ở băng rôn. */
export function EventSaleBadge({
  sessions,
  renderedAt,
}: {
  sessions: PublicSession[];
  renderedAt: number;
}) {
  const { status } = useEventSale(sessions, renderedAt);
  return <Badge tone={SALE_STATUS_TONE[status]}>{SALE_STATUS_LABEL[status]}</Badge>;
}

/**
 * Giá "từ" và nút "Mua vé ngay" — ở băng rôn và ở thanh dính đáy trên màn hẹp. Không còn suất nào
 * mua được thì nút biến mất và chỗ giá nói rõ vì sao.
 */
export function EventBuyArea({
  sessions,
  renderedAt,
  anchor,
  variant,
}: {
  sessions: PublicSession[];
  renderedAt: number;
  anchor: string;
  variant: 'hero' | 'sticky';
}) {
  const { status, purchasable, fromPrice } = useEventSale(sessions, renderedAt);
  const canBuy = purchasable.length > 0;

  const price =
    canBuy && fromPrice !== null ? (
      variant === 'hero' ? (
        <>
          <span className={styles.heroPriceLabel}>Giá từ</span>
          <MoneyText amountVnd={fromPrice} strong />
        </>
      ) : (
        <>
          Từ <MoneyText amountVnd={fromPrice} strong />
        </>
      )
    ) : variant === 'hero' ? (
      <span className={styles.heroPriceOff}>{SALE_STATUS_LABEL[status]}</span>
    ) : (
      SALE_STATUS_LABEL[status]
    );

  const cta = canBuy ? (
    <a className={styles.heroCta} href={`#${anchor}`}>
      Mua vé ngay
    </a>
  ) : null;

  if (variant === 'sticky') {
    return (
      <>
        <span className={styles.stickyPrice}>{price}</span>
        {cta}
      </>
    );
  }
  return (
    <>
      <p className={styles.heroPrice}>{price}</p>
      {cta}
    </>
  );
}

/** Câu dẫn của khối "Thông tin vé" — chỉ hướng dẫn cách mua khi còn suất mua được. */
export function TicketsLead({
  sessions,
  renderedAt,
}: {
  sessions: PublicSession[];
  renderedAt: number;
}) {
  const { status, purchasable } = useEventSale(sessions, renderedAt);
  if (purchasable.length > 0) {
    return (
      <p className={styles.note}>
        Chọn khu và số lượng vé, hệ thống tự xếp ghế tốt nhất còn trống. Chỗ được giữ 10 phút để bạn
        thanh toán bằng chuyển khoản.
      </p>
    );
  }
  const reason =
    status === 'ENDED'
      ? 'Sự kiện đã kết thúc. Bạn vẫn xem được thông tin, sơ đồ và giá vé tham khảo.'
      : status === 'LIVE'
        ? 'Sự kiện đang diễn ra, không nhận đặt vé mới.'
        : status === 'SALES_CLOSED'
          ? 'Sự kiện đã đóng bán vé. Bạn vẫn xem được thông tin, sơ đồ và giá vé tham khảo.'
          : status === 'NOT_OPEN' || status === 'NO_TIERS'
            ? 'Sự kiện chưa mở bán vé. Xem mốc mở bán ở từng suất bên dưới.'
            : null;
  return reason ? <p className={styles.note}>{reason}</p> : null;
}

/**
 * Một suất diễn: ngày giờ, trạng thái, nút chọn chỗ (hoặc lý do không mua được), bảng hạng vé.
 *
 * Bảng hạng vé vẫn hiện ở mọi trạng thái — giá tham khảo là thông tin, không phải lời mời mua.
 */
export function SessionCard({
  session,
  eventSlug,
  defaultOpen,
  renderedAt,
}: {
  session: PublicSession;
  /** Gắn vào link mua để trang đặt vé tra thẳng sự kiện này, không phải đọc cả catalog. */
  eventSlug: string;
  /** Bảng hạng vé dài có mở sẵn không — xem `TicketTiers`. */
  defaultOpen: boolean;
  renderedAt: number;
}) {
  const windows = useMemo(() => [toWindow(session)], [session]);
  const now = useSaleClock(windows, renderedAt);
  const status = sessionSaleStatus(windows[0]!, now);
  const canBuy = isPurchasable(status);
  const message = saleStatusMessage(status, session, formatOpen);
  const price = fromPriceOf(session);

  // Chỉ hiện giờ kết thúc khi nó rơi vào cùng ngày. Suất chạy qua nửa đêm sẽ hiện "18:00 – 00:00",
  // đọc như thể kết thúc trước lúc bắt đầu.
  const sameDayEnd =
    session.endsAt !== null && formatDate(session.startsAt) === formatDate(session.endsAt);

  return (
    <li className={styles.session} data-sale-status={status}>
      <div className={styles.sessionHead}>
        <div>
          <p className={styles.sessionDate}>{formatDateLong(session.startsAt)}</p>
          <p className={styles.sessionTime}>
            {formatTime(session.startsAt)}
            {sameDayEnd ? ` – ${formatTime(session.endsAt as string)}` : ''}
          </p>
          <p className={styles.sessionStatus}>
            <Badge tone={SALE_STATUS_TONE[status]}>{SALE_STATUS_LABEL[status]}</Badge>
            {status === 'CLOSING_SOON' && session.salesCloseAt ? (
              <span className={styles.sessionStatusNote}>
                Đóng bán lúc {formatTime(session.salesCloseAt)} · {formatDate(session.salesCloseAt)}
              </span>
            ) : null}
          </p>
        </div>

        <div className={styles.sessionAction}>
          {price === null ? (
            <span className={styles.notOnSale}>Chưa có hạng vé</span>
          ) : (
            <span className={styles.sessionPrice}>
              {canBuy ? 'Từ ' : 'Giá tham khảo từ '}
              <MoneyText amountVnd={price} strong />
            </span>
          )}
          {canBuy ? (
            // `Link` mang style của nút thay vì `<Button onClick={router.push}>`: đây là một
            // điều hướng thật, nên nó phải mở được bằng Ctrl+click và chuột giữa.
            <Link
              className={styles.sessionCta}
              href={`/booking/${session.id}?event=${encodeURIComponent(eventSlug)}`}
            >
              Chọn chỗ
            </Link>
          ) : status === 'NOT_OPEN' || status === 'NO_TIERS' ? (
            // Chưa mở bán: nút vẫn hiện nhưng khoá, dòng bên dưới nói vì sao. Ẩn hẳn thì khách
            // không biết suất này rồi sẽ bán.
            <Button variant="primary" disabled aria-describedby={`sale-${session.id}`}>
              Chọn chỗ
            </Button>
          ) : null}
        </div>
      </div>

      {message ? (
        <p className={styles.saleWindow} id={`sale-${session.id}`} role="status">
          {message}
        </p>
      ) : null}

      <TicketTiers tiers={session.tiers} defaultOpen={defaultOpen} />
    </li>
  );
}
