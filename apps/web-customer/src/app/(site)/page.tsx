import {
  getPublicEvent,
  listPublicEvents,
  listTrendingEvents,
  type PublicEventCard,
} from '@nexaticket/ts-sdk';
import {
  CarouselRow,
  EmptyState,
  EVENT_CATEGORIES,
  EventCard,
  coverGradient,
  eventCategoryLabel,
  cardSaleStatus,
  eventSaleStatus,
  isPurchasable,
  eventScheduleLabel,
  formatDate,
  formatNumber,
  formatTime,
  formatVnd,
} from '@nexaticket/ui';
import Link from 'next/link';
import { CategoryDiscovery } from '@/components/CategoryDiscovery';
import { HeroCarousel, type HeroSlide } from '@/components/HeroCarousel';
import { OpenAssistantButton } from '@/components/OpenAssistantButton';
import { SavableCard } from '@/components/SaveEventButton';
import { serverApi } from '@/lib/server-api';
import styles from './page.module.css';

/**
 * C-HOME — tông Framer (`design-md/framer/DESIGN.md`, token ở `app/framer-theme.css`).
 *
 * Nhịp trang theo Framer: mỗi dải một tuyên bố, nền đen làm khoảng thở, và ĐÚNG HAI thẻ gradient
 * chen giữa để ngắt nhịp — ba thẻ trở lên là "moodboard", không còn là hệ thống nữa.
 *
 *   1. Mở đầu: tiêu đề cỡ áp phích + số liệu thật từ catalog + hai nút viên thuốc.
 *   2. Băng rôn xoay vòng — nằm trong màn hình đầu: nội dung vẫn đi trước thương hiệu.
 *   3. Dải sáng "khám phá theo thể loại" (`CategoryDiscovery`) → lưới "Mới mở bán" → dải "Bán chạy".
 *   4. Hai thẻ gradient: trợ lý AI và lối vào cho ban tổ chức.
 *   5. Các dải theo thể loại → "Sắp diễn ra" dạng lịch diễn (đổi chế độ hiển thị để ngắt nhịp).
 *
 * Mỗi khối là **một truy vấn thật có nghĩa**, không phải cắt một danh sách rồi đặt bốn cái tên
 * khác nhau. Cụ thể:
 *
 * - "Mới mở bán" — trang đầu của `GET /v1/events`. Backend sắp `ORDER BY published_at DESC`
 *   và **không có** chỉ số phổ biến nào (không lượt xem, không vé đã bán trên catalog), nên
 *   "nổi bật" ở đây nghĩa là *sàn vừa mở bán* — đó là thứ tự do chính nền tảng quyết định, không
 *   phải con số bịa ra.
 * - Ba khối thể loại — lọc thật bằng tham số `category`.
 * - "Sắp diễn ra" — sắp theo `nextSessionAt` tăng dần. Backend chưa nhận tham số sắp xếp nên phải
 *   sắp ở đây, trên một lượt lấy có giới hạn (backend chặn trần `size` ở 60). Khi catalog vượt 60
 *   sự kiện đang bán thì khối này chỉ đúng trong phạm vi đó — cần thêm `sort=startsAt` ở backend
 *   để làm cho tử tế.
 * - Dòng số liệu ở đầu trang — `total` và `cities` của chính lượt gọi trên, không đếm tay.
 */

/** Backend đặt Cache-Control 2 phút; ISR ở đây khớp theo để hai lớp cache không đá nhau. */
export const revalidate = 120;

/** Trần `size` của backend. Lấy hết trong một lượt để còn sắp theo ngày diễn. */
const MAX_PAGE_SIZE = 60;

/** Lịch diễn chỉ giữ vài dòng: nó là lối tắt, trang /events mới là danh sách đầy đủ. */
const AGENDA_LENGTH = 6;

const CATEGORY_ROWS = [
  { category: 'nhac-song', title: 'Ca nhạc' },
  { category: 'san-khau', title: 'Sân khấu & Nghệ thuật' },
  { category: 'the-thao', title: 'Thể thao' },
] as const;

/** Ngày trong lịch diễn — cùng múi giờ với `formatDate` để thẻ và lịch không lệch nhau một ngày. */
const AGENDA_DAY = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const AGENDA_MONTH = new Intl.DateTimeFormat('vi-VN', {
  month: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const AGENDA_WEEKDAY = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/**
 * Sơ đồ ghế minh hoạ trong thẻ "Ban tổ chức" — thuần trang trí (`aria-hidden`), không phải số liệu.
 * Khối giữa gần sân khấu "bán" trước, rải vài ghế đang giữ: trông như một sơ đồ đang mở bán thật.
 */
const SEAT_COLUMNS = 12;
const SEAT_MOCK = Array.from({ length: SEAT_COLUMNS * 6 }, (_, index) => {
  const row = Math.floor(index / SEAT_COLUMNS);
  const column = index % SEAT_COLUMNS;
  const distance = Math.abs(column - (SEAT_COLUMNS - 1) / 2) + row * 1.6;
  if (distance < 4) return 'sold';
  return (index * 7) % 11 === 0 ? 'held' : 'free';
});

/**
 * Tải dữ liệu trang chủ, và **không ném** khi catalog không với tới được.
 *
 * Trang này là trang tĩnh có ISR, nên lần dựng đầu tiên xảy ra lúc `next build`. Để nó ném thì cả
 * bản build chết với `Error occurred prerendering page "/"` — nghĩa là không build được frontend
 * nếu backend chưa chạy. Đó là ràng buộc sai: hai bên deploy độc lập, và CI của frontend không có
 * lý do gì phải dựng cả cụm backend lên chỉ để biên dịch.
 *
 * Đổi lại, hỏng thì phải **nói ra**, không được im lặng hiện một trang trống trông như "chưa có sự
 * kiện nào". Nơi gọi hiện hẳn một khối lỗi, và ISR 2 phút tự thay bằng bản đúng ngay khi backend
 * trở lại — không cần deploy lại.
 */
async function loadHome() {
  try {
    const [latest, trending, ...categoryPages] = await Promise.all([
      listPublicEvents(serverApi, { size: MAX_PAGE_SIZE }),
      // `catch` riêng cho hàng "đang hot": nó phụ thuộc service thống kê, còn cả trang chủ thì
      // không. Để nó rơi vào `catch` chung thì một service phụ trợ hỏng sẽ xoá sạch trang chủ —
      // đúng thứ mà backend đã cố tránh bằng cách trả danh sách rỗng thay vì lỗi.
      listTrendingEvents(serverApi, 8).catch(() => []),
      ...EVENT_CATEGORIES.map(({ value }) =>
        listPublicEvents(serverApi, {
          category: value,
          size: CATEGORY_ROWS.some(({ category }) => category === value) ? 12 : 1,
        }).catch(() => null),
      ),
    ]);
    const categories = EVENT_CATEGORIES.map((entry, index) => ({
      ...entry,
      page: categoryPages[index],
    }));
    return { ok: true as const, latest, trending, categories };
  } catch {
    return { ok: false as const };
  }
}

type ScheduledEvent = PublicEventCard & { nextSessionAt: string };

/** Số slide của băng rôn, và số sự kiện tối đa được tra chi tiết để chọn ra chúng. */
const HERO_SLIDES = 3;
const HERO_CANDIDATES = 6;

/**
 * Sự kiện cho băng rôn "Mua vé ngay" — chỉ những sự kiện CÒN MUA ĐƯỢC.
 *
 * Thẻ có khung bán (catalog trả `salesOpenUntil`) thì quyết ngay bằng `cardSaleStatus`. Backend cũ
 * chưa trả trường đó: tra chi tiết vài ứng viên đầu và lọc bằng quy tắc chung. Tra hỏng thì giữ
 * ứng viên: trang sự kiện vẫn tự nói đúng trạng thái, và băng rôn trống còn tệ hơn.
 */
async function pickHeroEvents(featured: ScheduledEvent[]): Promise<ScheduledEvent[]> {
  const now = Date.now();
  if (featured.some((event) => event.salesOpenUntil !== undefined)) {
    return featured
      .filter((event) => {
        const status = cardSaleStatus(event, now);
        return status !== null && isPurchasable(status);
      })
      .slice(0, HERO_SLIDES);
  }
  const candidates = featured.slice(0, HERO_CANDIDATES);
  const checks = await Promise.all(
    candidates.map((event) =>
      getPublicEvent(serverApi, event.slug)
        .then((detail) =>
          isPurchasable(
            eventSaleStatus(
              detail.sessions.map((session) => ({ ...session, tierCount: session.tiers.length })),
              now,
            ),
          ),
        )
        .catch(() => true),
    ),
  );
  return candidates.filter((_, index) => checks[index]).slice(0, HERO_SLIDES);
}

/**
 * Chỉ sự kiện còn suất sắp diễn mới được lên các hàng thẻ của trang chủ.
 *
 * Catalog vẫn trả sự kiện đã diễn xong (để trang chi tiết và lịch sử đơn còn mở được), và thống kê
 * "bán chạy" đếm cả vé đã bán cho chúng. Để lọt lên trang chủ thì khách thấy thẻ "Đã diễn ra" kèm
 * giá "Từ 350.000 ₫", bấm vào và không mua được — đúng lỗi làm mất lòng tin nhất.
 */
function isUpcoming(event: PublicEventCard): event is ScheduledEvent {
  return event.nextSessionAt !== null;
}

export default async function HomePage() {
  const result = await loadHome();

  if (!result.ok) {
    return (
      <main data-theme="framer" className={styles.page}>
        <div className={`${styles.container} ${styles.failed}`}>
          <EmptyState
            title="Chưa tải được danh sách sự kiện"
            description="Máy chủ đang không phản hồi. Trang sẽ tự cập nhật khi có lại — bạn có thể tải lại sau ít phút."
            action={
              <Link className={`${styles.pill} ${styles.pillSecondary}`} href="/events">
                Thử mở trang sự kiện
              </Link>
            }
          />
        </div>
      </main>
    );
  }

  const { latest, categories, trending } = result;
  // Số sự kiện mỗi thể loại. Lượt gọi riêng của một thể loại có thể hỏng (gateway giới hạn tần
  // suất) — khi ấy đếm từ danh sách chính nếu nó đã chứa đủ mọi sự kiện, để thẻ không biến mất và
  // tổng các thẻ luôn khớp con số "N sự kiện" ở đầu trang. Không đếm được thì vẫn hiện thẻ, chỉ
  // bỏ con số — mất cả thẻ "Hội thảo" chỉ vì một request trượt là lỗi khách đã thấy.
  const listedAll = latest.items.length >= latest.total;
  const availableCategories = categories
    .map((entry) => ({
      ...entry,
      count:
        entry.page?.total ??
        (listedAll ? latest.items.filter((event) => event.category === entry.value).length : null),
    }))
    .filter(({ count }) => count === null || count > 0)
    .map((entry) => ({
      value: entry.value,
      label: entry.label,
      count: entry.count,
      // Ảnh thẻ là poster của một sự kiện thật trong thể loại: trước hết từ lượt gọi riêng của
      // thể loại, rồi từ danh sách chính (lượt riêng chỉ lấy 1 sự kiện ở vài thể loại, và có thể
      // hỏng). Không có ảnh nào thì thẻ dùng nền màu — không ảnh minh hoạ, không placeholder.
      imageUrl:
        [...(entry.page?.items ?? []), ...latest.items].find(
          (event) => event.category === entry.value && event.posterUrl,
        )?.posterUrl ?? null,
    }));
  const featured = latest.items.filter(isUpcoming).slice(0, 8);
  const hot = trending.filter(isUpcoming);
  // "Tạo sự kiện" dẫn sang app của ban tổ chức — khác app, nên là link tuyệt đối (như header).
  const organizerUrl = process.env.NEXT_PUBLIC_ADMIN_URL ?? 'http://localhost:3001';

  // Sự kiện chưa có suất nào thì không thuộc về khối "sắp diễn ra" — xếp nó vào đâu cũng sai.
  const upcoming = latest.items
    .filter(isUpcoming)
    .sort((a, b) => a.nextSessionAt.localeCompare(b.nextSessionAt))
    .slice(0, AGENDA_LENGTH);

  const heroEvents = await pickHeroEvents(featured);
  const slides: HeroSlide[] = heroEvents.map((event) => ({
    href: `/events/${event.slug}`,
    kicker: event.city ?? 'Sắp diễn ra',
    title: event.title,
    meta: [event.nextSessionAt ? formatDate(event.nextSessionAt) : null, event.venueName]
      .filter(Boolean)
      .join(' · '),
    background: coverGradient(event.slug),
    imageUrl: event.posterUrl ?? undefined,
  }));

  const summary = [
    `${formatNumber(latest.total)} sự kiện`,
    latest.cities.length > 1 ? `${latest.cities.length} thành phố` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <main data-theme="framer" className={styles.page}>
      <section className={`${styles.container} ${styles.intro}`} aria-labelledby="home-title">
        <div>
          {latest.total > 0 ? <p className={styles.eyebrow}>{summary}</p> : null}
          {/* Hai tông trong một tiêu đề: dòng sau lùi về ink-muted — phân cấp bằng sáng/tối,
              không bằng màu, đúng tinh thần Framer. */}
          <h1 id="home-title" className={styles.display}>
            Đêm nay <span className={styles.displayMuted}>có gì hay?</span>
          </h1>
        </div>
        <div className={styles.introAside}>
          <p className={styles.lead}>Tìm show, chọn ghế, nhận vé điện tử — chỉ trong vài phút.</p>
          {/* Một nút duy nhất: "Vé của tôi" đã có trên header và bottom nav, nhắc lại lần thứ ba ở
              đây chỉ tranh chỗ với nút chính. */}
          <div className={styles.actions}>
            <Link className={`${styles.pill} ${styles.pillPrimary}`} href="/events">
              Tìm sự kiện
            </Link>
          </div>
        </div>
      </section>

      {slides.length > 0 ? (
        <section className={`${styles.container} ${styles.showcase}`}>
          <HeroCarousel slides={slides} />
        </section>
      ) : null}

      {availableCategories.length > 0 ? (
        <CategoryDiscovery id="categories-title" categories={availableCategories} />
      ) : null}

      {featured.length > 0 ? (
        <section
          className={`${styles.container} ${styles.section}`}
          aria-labelledby="featured-title"
        >
          <SectionHead
            id="featured-title"
            title="Mới mở bán"
            lead="Vừa mở bán — chọn được chỗ đẹp."
          />
          <div className={styles.grid}>{featured.map(toCard)}</div>
        </section>
      ) : null}

      {/*
        Đặt trên các hàng thể loại vì nó là hàng có nhiều khả năng dẫn tới một lượt mua nhất — và
        đặt DƯỚI "Mới mở bán" vì hàng kia luôn có nội dung, còn hàng này rỗng khi chưa ai mua
        vé. Một hàng rỗng ở ngay đầu trang làm trang chủ trông như hỏng.
      */}
      {hot.length > 0 ? (
        <div className={`${styles.container} ${styles.row}`}>
          <CarouselRow title="Bán chạy" seeAllHref="/events">
            {hot.map(toCard)}
          </CarouselRow>
        </div>
      ) : null}

      <section
        className={`${styles.container} ${styles.spotlights}`}
        aria-label="Thêm từ NexaTicket"
      >
        <article className={`${styles.spotlight} ${styles.spotlightViolet}`}>
          <div>
            <p className={styles.spotlightEyebrow}>Trợ lý AI</p>
            <h2 className={styles.spotlightTitle}>
              Nói điều bạn muốn xem, trợ lý lo phần còn lại.
            </h2>
            <p className={styles.spotlightBody}>
              Tìm sự kiện, chọn suất và hạng vé, rồi giữ chỗ cho bạn ngay trong khung chat.
            </p>
          </div>
          <div className={styles.spotlightFoot}>
            <OpenAssistantButton className={`${styles.pill} ${styles.pillPrimary}`}>
              Hỏi trợ lý
            </OpenAssistantButton>
            <div className={styles.chatMock} aria-hidden="true">
              <p className={styles.bubbleMe}>Thứ Bảy này ở Hà Nội có show nào?</p>
              <p className={styles.bubbleBot}>Có mấy đêm nhạc đang mở bán. Bạn chọn suất nhé:</p>
              <div className={styles.mockChips}>
                <span>19:30</span>
                <span>Hạng VIP</span>
                <span>2 vé</span>
              </div>
            </div>
          </div>
        </article>

        <article className={`${styles.spotlight} ${styles.spotlightSunset}`}>
          <div>
            <p className={styles.spotlightEyebrow}>Dành cho ban tổ chức</p>
            <h2 className={styles.spotlightTitle}>Mở bán vé cho sự kiện của bạn.</h2>
            <p className={styles.spotlightBody}>
              Tạo sự kiện, theo dõi doanh thu và soát vé tại cửa — trên cùng một trang quản lý.
            </p>
          </div>
          <div className={styles.spotlightFoot}>
            <a className={`${styles.pill} ${styles.pillPrimary}`} href={organizerUrl}>
              Tạo sự kiện
            </a>
            <div className={styles.seatMock} aria-hidden="true">
              <span className={styles.stage}>Sân khấu</span>
              <div
                className={styles.seats}
                style={{ gridTemplateColumns: `repeat(${SEAT_COLUMNS}, 1fr)` }}
              >
                {SEAT_MOCK.map((state, index) => (
                  <span key={index} data-state={state} />
                ))}
              </div>
            </div>
          </div>
        </article>
      </section>

      {CATEGORY_ROWS.map((row) => {
        const page = categories.find((entry) => entry.value === row.category)?.page;
        if (!page || !page.items.some(isUpcoming)) return null;

        return (
          <div key={row.category} className={`${styles.container} ${styles.row}`}>
            <CarouselRow title={row.title} seeAllHref={`/events?category=${row.category}`}>
              {page.items.filter(isUpcoming).map(toCard)}
            </CarouselRow>
          </div>
        );
      })}

      {/*
        Lịch diễn thay vì thêm một dải thẻ nữa: cùng dữ liệu nhưng đổi chế độ hiển thị — Framer
        tách các dải bằng "đổi chế độ" chứ không bằng đường kẻ. Và với câu hỏi "sắp có gì", ngày
        diễn mới là thứ người ta dò trước tiên, nên ngày đứng đầu dòng, cỡ lớn.
      */}
      {upcoming.length > 0 ? (
        <section
          className={`${styles.container} ${styles.section}`}
          aria-labelledby="upcoming-title"
        >
          <SectionHead id="upcoming-title" title="Sắp diễn ra" lead="Theo ngày diễn gần nhất." />
          <ol className={styles.agenda}>
            {upcoming.map((event) => (
              <li key={event.slug}>
                <AgendaRow event={event} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </main>
  );
}

function SectionHead({ id, title, lead }: { id: string; title: string; lead: string }) {
  return (
    <div className={styles.sectionHead}>
      <div>
        <h2 id={id} className={styles.sectionTitle}>
          {title}
        </h2>
        <p className={styles.sectionLead}>{lead}</p>
      </div>
      <Link className={styles.seeAll} href="/events">
        Xem tất cả
      </Link>
    </div>
  );
}

function AgendaRow({ event }: { event: ScheduledEvent }) {
  const startsAt = new Date(event.nextSessionAt);
  const meta = [
    `${AGENDA_WEEKDAY.format(startsAt)}, ${formatTime(startsAt)}`,
    event.venueName ?? event.city,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link className={styles.agendaLink} href={`/events/${event.slug}`}>
      <time className={styles.agendaDate} dateTime={event.nextSessionAt}>
        <span className={styles.agendaDay}>{AGENDA_DAY.format(startsAt)}</span>
        <span className={styles.agendaMonth}>Tháng {AGENDA_MONTH.format(startsAt)}</span>
      </time>
      <div className={styles.agendaBody}>
        <h3 className={styles.agendaTitle}>{event.title}</h3>
        <p className={styles.agendaMeta}>{meta}</p>
      </div>
      <p className={styles.agendaPrice}>
        {event.fromPriceVnd === null ? 'Chưa mở bán' : `Từ ${formatVnd(event.fromPriceVnd)}`}
      </p>
      <span className={styles.agendaArrow} aria-hidden="true">
        →
      </span>
    </Link>
  );
}

function toCard(event: PublicEventCard) {
  return (
    <SavableCard key={event.slug} slug={event.slug} title={event.title}>
      <EventCard
        href={`/events/${event.slug}`}
        title={event.title}
        tag={eventCategoryLabel(event.category)}
        dateLabel={eventScheduleLabel(event)}
        saleStatus={cardSaleStatus(event)}
        venueLabel={event.venueName ?? event.city ?? '—'}
        fromPriceVnd={event.fromPriceVnd}
        imageUrl={event.posterUrl ?? undefined}
        coverSeed={event.slug}
      />
    </SavableCard>
  );
}
