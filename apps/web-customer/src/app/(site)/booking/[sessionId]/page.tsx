import { formatDateLong, formatTime, isPurchasable, sessionSaleStatus } from '@nexaticket/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookingSteps } from '@/components/BookingSteps';
import { ScrollToTop } from '@/components/ScrollToTop';
import { SaleUnavailable } from '@/components/SaleUnavailable';
import { SeatPicker } from '@/components/SeatPicker';
import { getPublicEvent } from '@nexaticket/ts-sdk';
import { findSession } from '@/lib/session-index';
import { serverApi } from '@/lib/server-api';
import styles from './booking-page.module.css';

/**
 * C-SEATS — chọn chỗ cho một suất diễn.
 *
 * <h3>Vì sao trang này cần đăng nhập</h3>
 *
 * Không nằm trong `publicPaths` của middleware, nên khách chưa đăng nhập bị đẩy sang `/login` rồi
 * quay lại đúng đây. Đó là cố ý: giữ chỗ gắn với một tài khoản (trần mua vé tính theo người), nên
 * cho xem sơ đồ rồi mới bắt đăng nhập ở bước bấm là hứa một thứ chưa chắc còn.
 *
 * <h3>Vì sao vẫn tra ngược ra tên sự kiện ở server</h3>
 *
 * Sơ đồ chỗ do inventory-service trả và nó không biết sự kiện tên gì — nó chỉ có
 * `eventSessionId`. Không tra thì tiêu đề trang là một UUID, và khách mở nhầm tab không có cách
 * nào biết mình đang mua vé sự kiện nào.
 */
export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ zone?: string | string[]; event?: string | string[] }>;
}) {
  const { sessionId } = await params;
  const query = await searchParams;
  // Khu khách đã bấm trên sơ đồ ở trang sự kiện: chọn sẵn 1 vé ở khu đó.
  const initialZone = typeof query.zone === 'string' ? query.zone : undefined;
  // Slug sự kiện link mang theo: tra thẳng một sự kiện thay vì đọc cả catalog.
  const session = await findSession(
    sessionId,
    typeof query.event === 'string' ? query.event : undefined,
  );

  // Suất không có trong catalog đang bán: hoặc id sai, hoặc sự kiện đã bị rút xuống. Cả hai đều là
  // 404 với khách — 404 không tiết lộ suất đó có tồn tại hay không.
  if (!session) notFound();

  // Kiểm trạng thái bán NGAY khi vào trang — link cũ, link chia sẻ, hay tab mở từ hôm qua đều có
  // thể trỏ vào suất đã đóng bán. Không chặn ở đây thì khách chọn vé xong mới bị inventory từ chối.
  // Đây vẫn chỉ là lớp giao diện: inventory kiểm lại khung bán ở mỗi lượt giữ chỗ.
  const saleWindow = {
    startsAt: session.startsAt,
    endsAt: session.endsAt,
    salesOpenAt: session.salesOpenAt,
    salesCloseAt: session.salesCloseAt,
    tierCount: session.tierCount,
  };
  const renderedAt = Date.now();
  const saleStatus = sessionSaleStatus(saleWindow, renderedAt);
  const closed = !isPurchasable(saleStatus);

  // Sơ đồ ban tổ chức tải lên. Lấy ở server chứ không để SeatPicker tự hỏi: trang này đã chờ một
  // lượt gọi catalog rồi, và thêm một lượt nữa từ trình duyệt nghĩa là khối sơ đồ nhảy vào sau khi
  // khách đã bắt đầu đọc bảng giá. Hỏng thì bỏ qua — sơ đồ là thứ phụ, không phải điều kiện để bán
  // vé.
  const seatMapImageUrl = closed ? null : await loadSeatMapImage(session.slug);

  return (
    <main className={styles.page}>
      <ScrollToTop />
      {/*
        Breadcrumb dừng ở tên sự kiện, KHÔNG lặp lại bước hiện tại.

        Ngay dưới nó là stepper mở đầu bằng "① Chọn chỗ". Hai thanh điều hướng nằm sát nhau cùng
        nói một điều đọc như lỗi dựng hình — và mục cuối của breadcrumb vốn không bấm được, nên nó
        không giúp đi đâu cả. Phần còn lại thì có việc thật: quay về trang sự kiện.
      */}
      <nav className={styles.breadcrumb} aria-label="Đường dẫn">
        <Link href="/">Trang chủ</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/events/${session.slug}`}>{session.eventTitle}</Link>
      </nav>

      {closed ? null : <BookingSteps current="seats" />}

      <header className={styles.header}>
        <h1 className={styles.title}>{session.eventTitle}</h1>
        <p className={styles.meta}>
          {formatDateLong(session.startsAt)} · {formatTime(session.startsAt)}
          {session.venueName ? ` · ${session.venueName}` : ''}
          {session.city ? `, ${session.city}` : ''}
        </p>
      </header>

      {closed ? (
        <SaleUnavailable status={saleStatus} session={saleWindow} eventSlug={session.slug} />
      ) : (
        <SeatPicker
          eventSessionId={sessionId}
          eventSlug={session.slug}
          eventTitle={session.eventTitle}
          seatMapImageUrl={seatMapImageUrl}
          initialZone={initialZone}
          saleWindow={saleWindow}
          renderedAt={renderedAt}
        />
      )}
    </main>
  );
}

async function loadSeatMapImage(slug: string): Promise<string | null> {
  try {
    return (await getPublicEvent(serverApi, slug)).seatMapImageUrl;
  } catch {
    return null;
  }
}
