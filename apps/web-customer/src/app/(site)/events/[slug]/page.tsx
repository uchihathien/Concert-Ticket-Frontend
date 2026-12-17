import {
  ApiError,
  fromPriceOf,
  getPublicEvent,
  type PublicEventDetail,
  type PublicSession,
} from '@nexaticket/ts-sdk';
import {
  Badge,
  Button,
  MoneyText,
  PosterImage,
  coverGradient,
  eventCategoryLabel,
  formatDate,
  formatDateLong,
  formatTime,
} from '@nexaticket/ui';
import type { Metadata } from 'next';
import { cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { serverApi } from '@/lib/server-api';
import { DEFAULT_OG_IMAGE, SITE_URL } from '@/lib/site';
import { EventSeatMapPreview } from '@/components/EventSeatMapPreview';
import { TicketTiers } from '@/components/TicketTiers';
import styles from './detail.module.css';
import { SaveEventButton } from '@/components/SaveEventButton';
import { AskAssistantButton } from '@/components/AskAssistantButton';
import { PageEventRegistrar } from '@/components/PageEventRegistrar';

/** Backend đặt Cache-Control 2 phút; ISR khớp theo. */
export const revalidate = 120;

/** Neo của khối thông tin vé — nút CTA ở băng rôn cuộn xuống đây. */
const TICKETS_ANCHOR = 'thong-tin-ve';

/**
 * C-DETAIL — trang công khai, có SEO.
 *
 * Bố cục theo quy ước của sàn bán vé: băng rôn tràn viền có poster làm nền mờ, khối thông tin
 * (tên, ngày, địa điểm, giá từ, nút mua) nằm đè lên bên trái, poster thật bên phải. Bên dưới là
 * các khối một cột: Giới thiệu → Thông tin vé → Địa điểm.
 *
 * Bỏ cột phải: bản trước lặp lại đúng ba dòng ngày/địa điểm/giá đã có ở băng rôn. Cùng một thông
 * tin ở hai chỗ trên cùng một màn hình thì một trong hai chỗ là thừa.
 *
 * Không còn `generateStaticParams`: danh sách sự kiện thay đổi theo ngày, nên sinh sẵn đường dẫn
 * lúc build sẽ bỏ sót mọi sự kiện xuất bản sau đó. ISR 2 phút cho HTML đầy đủ mà vẫn theo kịp.
 *
 * "Mua vé ngay" ở băng rôn cuộn xuống khối vé chứ không nhảy thẳng vào một suất: sự kiện thường
 * có nhiều suất, và chọn hộ khách một suất là đoán sai một nửa số lần. Từ đó mỗi suất có nút
 * "Chọn chỗ" riêng dẫn sang `/booking/{sessionId}`.
 */
// `cache` gộp hai lần gọi trong cùng một lượt dựng trang (generateMetadata và trang) thành một
// request — bớt một nửa số lần chạm hạn mức của gateway cho mỗi trang sự kiện.
const loadEvent = cache(async (slug: string): Promise<PublicEventDetail | null> => {
  try {
    return await getPublicEvent(serverApi, slug);
  } catch (error) {
    // Slug sai hoặc sự kiện chưa xuất bản → 404 thật, để công cụ tìm kiếm bỏ đường dẫn chết.
    // Mọi lỗi khác (mạng, 5xx) phải ném tiếp: biến sự cố máy chủ thành "không tìm thấy" là giấu
    // mất một sự cố có thật.
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const event = await loadEvent(slug);
  if (!event) return { title: 'Không tìm thấy sự kiện — NexaTicket' };

  const description = describeEvent(event);
  const images = event.posterUrl
    ? [{ url: event.posterUrl, alt: `Áp phích ${event.title}` }]
    : [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: 'NexaTicket' }];

  return {
    title: `${event.title} — NexaTicket`,
    description,
    alternates: { canonical: `/events/${event.slug}` },
    openGraph: { type: 'website', title: event.title, description, images },
    twitter: { card: 'summary_large_image', title: event.title, description },
  };
}

/** Gộp mọi khoảng trắng (kể cả xuống dòng) để so hai đoạn chữ theo nội dung, không theo cách ngắt dòng. */
function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Tóm tắt đáng hiện dưới tiêu đề — hay `null` nếu nó chỉ là đầu của phần mô tả.
 *
 * Dữ liệu nhập từ nguồn ngoài thường lấy luôn 100 ký tự đầu của mô tả làm tóm tắt, cắt giữa câu
 * ("… Lưu ý: 1/ Về hoạt động benefits:"). Hiện nó ngay dưới tiêu đề là nhắc lại đúng đoạn khách sẽ
 * đọc ở "Giới thiệu", lại cụt ngủn — nên bỏ, để thông tin ngày giờ/địa điểm lên sát tiêu đề.
 */
function displaySummary(event: PublicEventDetail): string | null {
  const summary = squash(event.summary ?? '')
    .replace(/(…|\.\.\.)$/, '')
    .trim();
  if (!summary) return null;
  if (event.description && squash(event.description).startsWith(summary)) return null;
  return event.summary;
}

/** Tên dài hơn mức này thì dùng cỡ chữ nhỏ hơn: tên 60 ký tự ở cỡ 68px chiếm bốn dòng hero. */
const LONG_TITLE = 36;

/**
 * Mô tả ngắn cho thẻ meta: `summary` nếu ban tổ chức có viết, không thì tự ghép từ ngày diễn và
 * địa điểm — trang không có mô tả thì Google tự cắt một đoạn bất kỳ, thường là chữ của menu.
 */
function describeEvent(event: PublicEventDetail): string {
  if (event.summary?.trim()) return event.summary.trim();
  const first = event.sessions[0];
  const when = first ? `${formatDateLong(first.startsAt)} lúc ${formatTime(first.startsAt)}` : null;
  const where = [event.venueName, event.city].filter(Boolean).join(', ');
  return [`Mua vé ${event.title}`, when ? `diễn ra ${when}` : null, where ? `tại ${where}` : null]
    .filter(Boolean)
    .join(' ')
    .concat('. Thanh toán qua mã QR, nhận vé điện tử ngay trên NexaTicket.');
}

/**
 * Dữ liệu có cấu trúc schema.org/Event — để Google hiện thẻ sự kiện (ngày, địa điểm, giá) ngay
 * trong kết quả tìm kiếm. Mỗi suất diễn là một `Event` riêng, đúng hướng dẫn của Google cho sự
 * kiện nhiều buổi. Chỉ khai những gì có thật trong dữ liệu.
 */
function eventJsonLd(event: PublicEventDetail) {
  const url = `${SITE_URL}/events/${event.slug}`;
  const description = describeEvent(event);
  const location = {
    '@type': 'Place',
    name: event.venueName ?? event.city ?? 'Đang cập nhật',
    address: {
      '@type': 'PostalAddress',
      streetAddress: event.venueAddress ?? undefined,
      addressLocality: event.city ?? undefined,
      addressCountry: 'VN',
    },
  };

  return event.sessions.map((session) => {
    const prices = session.tiers.map((tier) => tier.priceVnd);
    const offers =
      prices.length > 0
        ? {
            '@type': 'AggregateOffer',
            url,
            priceCurrency: 'VND',
            lowPrice: Math.min(...prices),
            highPrice: Math.max(...prices),
            availability:
              salesCloseOf(session) > Date.now()
                ? 'https://schema.org/InStock'
                : 'https://schema.org/SoldOut',
            validFrom: session.salesOpenAt ?? undefined,
          }
        : undefined;
    return {
      '@context': 'https://schema.org',
      '@type': 'Event',
      name: event.title,
      description,
      url,
      image: event.posterUrl ? [event.posterUrl] : undefined,
      startDate: session.startsAt,
      endDate: session.endsAt ?? undefined,
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location,
      offers,
    };
  });
}

export default async function EventDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const event = await loadEvent(slug);
  if (!event) notFound();

  const now = Date.now();
  // Suất hiện ở dòng "Thời gian": suất sắp tới gần nhất. Sự kiện đã diễn xong thì là suất cuối —
  // trước đây luôn lấy suất đầu tiên, nên sự kiện nhiều suất mà suất đầu đã qua vẫn in ngày cũ.
  const byStart = [...event.sessions].sort(
    (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
  );
  const upcoming = byStart.filter((session) => Date.parse(session.startsAt) > now);
  const soonest = upcoming[0] ?? byStart.at(-1) ?? null;
  // "và N suất khác" chỉ đếm suất chưa diễn: đếm cả suất đã qua là hứa những ngày không còn mua được.
  const otherUpcoming = Math.max(0, upcoming.length - 1);

  // Suất còn bán được (hoặc sắp mở bán). Sự kiện đã qua vẫn giữ trang để tra cứu, nhưng nó không
  // được hiện giá và nút mua — bản trước vẫn mời "Mua vé ngay" ngay bên trên dòng
  // "Đã hết hạn bán vé" của chính suất đó.
  const sellable = event.sessions.filter((session) => salesCloseOf(session) > now);

  // Giá thấp nhất trong các suất CÒN BÁN, không phải của riêng suất đầu: khách đọc "từ 300.000đ"
  // rồi mở ra thấy suất nào cũng 500.000đ thì đó là con số sai, dù suất đầu tiên có đúng.
  const prices = sellable.map(fromPriceOf).filter((price): price is number => price !== null);
  const fromPrice = prices.length > 0 ? Math.min(...prices) : null;
  const ended = event.sessions.length > 0 && sellable.length === 0;
  const summary = displaySummary(event);

  const venueLine = [event.venueName, event.city].filter(Boolean).join(', ');
  const mapQuery = [event.venueName, event.venueAddress, event.city].filter(Boolean).join(', ');

  const jsonLd = eventJsonLd(event);

  return (
    <main>
      {jsonLd.length > 0 ? (
        <script
          type="application/ld+json"
          // `<` thoát thành \u003c để chuỗi trong dữ liệu (tên sự kiện do ban tổ chức nhập) không đóng
          // được thẻ script.
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd.length === 1 ? jsonLd[0] : jsonLd).replace(
              /</g,
              '\\u003c',
            ),
          }}
        />
      ) : null}
      <section className={styles.hero}>
        {/* Poster làm nền, thổi to và làm mờ. Sự kiện chưa có poster thì rơi về dải màu của
            chính nó — cùng dải màu với thẻ ở trang chủ, nên khách nhận ra mình vừa bấm vào đâu. */}
        <div className={styles.heroBackdrop} style={{ background: coverGradient(event.slug) }}>
          <PosterImage
            className={styles.heroBackdropImage}
            src={event.posterUrl}
            alt=""
            decorative
            // Ảnh ở màn đầu: `lazy` ở đây làm chính ảnh lớn nhất của trang về muộn hơn cần thiết.
            loading="eager"
          />
        </div>

        <div className={styles.heroInner}>
          <nav className={styles.crumbs} aria-label="Đường dẫn">
            <Link href="/">Trang chủ</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/events?category=${event.category}`}>
              {eventCategoryLabel(event.category)}
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{event.title}</span>
          </nav>

          <div className={styles.heroGrid}>
            <div className={styles.heroInfo}>
              <div className={styles.heroTags}>
                <Badge tone="accent">{eventCategoryLabel(event.category)}</Badge>
                {event.sessions.length === 0 ? <Badge tone="warn">Chưa mở bán</Badge> : null}
                {ended ? <Badge tone="warn">Đã kết thúc</Badge> : null}
              </div>

              <h1
                className={styles.title}
                data-long={event.title.length > LONG_TITLE ? 'true' : undefined}
              >
                {event.title}
              </h1>
              {summary ? <p className={styles.summary}>{summary}</p> : null}

              <dl className={styles.facts}>
                <div className={styles.fact}>
                  <dt className={styles.factLabel}>
                    <span className={styles.factIcon} aria-hidden="true">
                      ▤
                    </span>
                    Thời gian
                  </dt>
                  <dd className={styles.factBody}>
                    {soonest ? (
                      <>
                        {formatDateLong(soonest.startsAt)} · {formatTime(soonest.startsAt)}
                        {otherUpcoming > 0 ? (
                          <span className={styles.factNote}>và {otherUpcoming} suất khác</span>
                        ) : null}
                      </>
                    ) : (
                      'Chưa có suất diễn'
                    )}
                  </dd>
                </div>

                <div className={styles.fact}>
                  <dt className={styles.factLabel}>
                    <span className={styles.factIcon} aria-hidden="true">
                      ◎
                    </span>
                    Địa điểm
                  </dt>
                  <dd className={styles.factBody}>
                    {venueLine || '—'}
                    {event.venueAddress ? (
                      <span className={styles.factNote}>{event.venueAddress}</span>
                    ) : null}
                  </dd>
                </div>
              </dl>

              <div className={styles.heroBuy}>
                <p className={styles.heroPrice}>
                  {fromPrice === null ? (
                    <span className={styles.heroPriceOff}>
                      {ended ? 'Đã hết hạn bán vé' : 'Chưa mở bán'}
                    </span>
                  ) : (
                    <>
                      <span className={styles.heroPriceLabel}>Giá từ</span>
                      <MoneyText amountVnd={fromPrice} strong />
                    </>
                  )}
                </p>

                {sellable.length > 0 ? (
                  <a className={styles.heroCta} href={`#${TICKETS_ANCHOR}`}>
                    Mua vé ngay
                  </a>
                ) : null}

                <AskAssistantButton eventSlug={event.slug} eventTitle={event.title} />
                <PageEventRegistrar eventSlug={event.slug} eventTitle={event.title} />
              </div>
            </div>

            <div className={styles.heroPoster}>
              <div
                className={styles.heroPosterFrame}
                style={{ background: coverGradient(event.slug) }}
              >
                {/*
                  Poster chính — ảnh lớn nhất của trang, nên tải ngay thay vì lười. Ảnh hỏng thì
                  `PosterImage` gỡ mình đi và dải màu của sự kiện lộ ra, không để lại khung trống.
                */}
                <PosterImage
                  src={event.posterUrl}
                  alt={`Áp phích ${event.title}`}
                  loading="eager"
                />
                <SaveEventButton slug={event.slug} title={event.title} size="lg" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className={styles.page}>
        {event.description ? (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Giới thiệu</h2>
            <div className={styles.prose}>
              {event.description
                .split('\n')
                .filter(Boolean)
                .map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
            </div>
          </section>
        ) : null}

        <section className={styles.panel} id={TICKETS_ANCHOR}>
          <h2 className={styles.panelTitle}>Thông tin vé</h2>
          {/*
            Nói thẳng vì sao nút khoá. `title` không hiện trên màn cảm ứng, nên nếu không có dòng
            này thì trên điện thoại nút chỉ đơn giản là bấm không ăn.
          */}
          {sellable.length > 0 ? (
            <p className={styles.note}>
              Chọn khu và số lượng vé, hệ thống tự xếp ghế tốt nhất còn trống. Chỗ được giữ 10 phút
              để bạn thanh toán bằng chuyển khoản.
            </p>
          ) : null}
          {event.sessions.length === 0 ? (
            <p className={styles.note}>Sự kiện chưa có suất diễn nào đang mở bán.</p>
          ) : (
            <ul className={styles.sessions}>
              {event.sessions.map((session, index) => (
                // Suất đầu mở sẵn bảng hạng vé, các suất sau gập: bảng giá của chúng gần như luôn
                // giống hệt, và thanh ngày giờ của mỗi suất vẫn hiện giá "Từ …" cùng nút "Chọn chỗ".
                <SessionCard
                  key={session.id}
                  session={session}
                  eventSlug={event.slug}
                  defaultOpen={index === 0}
                />
              ))}
            </ul>
          )}
        </section>

        {/*
          Sơ đồ khán phòng đặt NGAY SAU danh sách suất và TRƯỚC khối địa điểm.
          Đó là thứ tự câu hỏi của người đang cân nhắc: có suất nào phù hợp không → chỗ ngồi thế nào
          và giá bao nhiêu → đi tới đó bằng cách nào. Đẩy sơ đồ xuống cuối trang thì phần lớn khách
          bấm "Chọn chỗ" mà chưa từng thấy hình khán phòng.
        */}
        {event.sessions.length > 0 ? (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Sơ đồ chỗ và giá vé</h2>
            <p className={styles.note}>
              Giá theo từng khu, gộp qua mọi suất diễn. Ở bước tiếp theo bạn chọn khu và số lượng —
              số ghế in trên vé.
            </p>
            <EventSeatMapPreview
              eventSlug={event.slug}
              sessions={event.sessions}
              seatMapImageUrl={event.seatMapImageUrl}
            />
          </section>
        ) : null}

        {/*
          Chỉ ghi những điều nền tảng BẢO ĐẢM cho mọi sự kiện. Giới hạn tuổi, giờ mở cửa và tên ban
          tổ chức chưa có trường trong dữ liệu sự kiện — bịa ra một con số thì khách đi sai giờ, nên
          để trống chứ không đoán.
        */}
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Thông tin cần biết</h2>
          <dl className={styles.infoList}>
            <div className={styles.infoItem}>
              <dt>Nhận vé</dt>
              <dd>
                Vé điện tử, phát ngay khi thanh toán thành công. Xem trong mục{' '}
                <Link href="/me/tickets">Vé của tôi</Link>.
              </dd>
            </div>
            <div className={styles.infoItem}>
              <dt>Vào cửa</dt>
              <dd>
                Xuất trình mã QR trên vé tại cửa soát vé. Mỗi mã dùng một lần, ảnh chụp màn hình
                không được chấp nhận.
              </dd>
            </div>
            <div className={styles.infoItem}>
              <dt>Thời gian giữ chỗ</dt>
              <dd>10 phút để thanh toán sau khi bấm “Giữ chỗ và thanh toán”.</dd>
            </div>
            <div className={styles.infoItem}>
              <dt>Đổi, hoàn vé</dt>
              <dd>
                Theo chính sách của ban tổ chức — xem <Link href="/terms">Điều khoản</Link> mục 4
                hoặc liên hệ <Link href="/support">Hỗ trợ</Link>.
              </dd>
            </div>
          </dl>
        </section>

        {venueLine ? (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Địa điểm</h2>
            <p className={styles.venueName}>{event.venueName ?? event.city}</p>
            {event.venueAddress ? (
              <p className={styles.venueAddress}>{event.venueAddress}</p>
            ) : null}
            {/*
              Link tra cứu trên Google Maps dựng từ chính địa chỉ trong database. Là URL tìm kiếm
              chứ không phải toạ độ hay place id — backend không lưu hai thứ đó, và bịa ra một
              điểm trên bản đồ thì khách sẽ đi nhầm chỗ.
            */}
            {mapQuery ? (
              <a
                className={styles.mapLink}
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`}
                target="_blank"
                rel="noreferrer"
              >
                Tìm trên Google Maps
              </a>
            ) : null}
          </section>
        ) : null}
      </div>

      {/* CTA dính đáy, chỉ trên màn hẹp: ở đó băng rôn đã cuộn khuất từ lâu. */}
      <div className={styles.stickyCta}>
        <span className={styles.stickyPrice}>
          {fromPrice === null ? (
            ended ? (
              'Đã hết hạn bán vé'
            ) : (
              'Chưa mở bán'
            )
          ) : (
            <>
              Từ <MoneyText amountVnd={fromPrice} strong />
            </>
          )}
        </span>
        {sellable.length > 0 ? (
          <a className={styles.heroCta} href={`#${TICKETS_ANCHOR}`}>
            Mua vé ngay
          </a>
        ) : null}
      </div>
    </main>
  );
}

/**
 * Một suất diễn: ngày giờ, cửa sổ bán vé, và bảng hạng vé.
 *
 * Bản trước chỉ nối tên hạng vé bằng dấu chấm giữa. Giá từng hạng là thứ khách cần để quyết định
 * và backend đã trả sẵn trong `tiers` — không hiện ra là bắt họ bấm vào mới biết.
 */
/**
 * Mốc ngừng bán của một suất.
 *
 * `salesCloseAt` có thể để trống, khi đó lấy giờ diễn: không ai bán vé cho một suất đã diễn xong.
 * Băng rôn và danh sách suất phải dùng chung hàm này, nếu không hai chỗ sẽ bất đồng về việc sự
 * kiện còn bán hay không.
 */
function salesCloseOf(session: PublicSession): number {
  const closes = session.salesCloseAt
    ? Date.parse(session.salesCloseAt)
    : Date.parse(session.startsAt);
  return Number.isNaN(closes) ? 0 : closes;
}

function SessionCard({
  session,
  eventSlug,
  defaultOpen,
}: {
  session: PublicSession;
  /** Gắn vào link mua để trang đặt vé tra thẳng sự kiện này, không phải đọc cả catalog. */
  eventSlug: string;
  /** Bảng hạng vé dài có mở sẵn không — xem `TicketTiers`. */
  defaultOpen: boolean;
}) {
  const price = fromPriceOf(session);
  const now = Date.now();

  // Chỉ hiện giờ kết thúc khi nó rơi vào cùng ngày. Suất chạy qua nửa đêm sẽ hiện "18:00 – 00:00",
  // đọc như thể kết thúc trước lúc bắt đầu.
  const sameDayEnd =
    session.endsAt !== null && formatDate(session.startsAt) === formatDate(session.endsAt);

  const opensAt = session.salesOpenAt ? Date.parse(session.salesOpenAt) : null;

  // Ba trạng thái tách bạch: chưa tới giờ mở bán, đã đóng, hoặc đang bán.
  const notYetOpen = opensAt !== null && opensAt > now;
  const closed = salesCloseOf(session) <= now;

  return (
    <li className={styles.session}>
      <div className={styles.sessionHead}>
        <div>
          <p className={styles.sessionDate}>{formatDateLong(session.startsAt)}</p>
          <p className={styles.sessionTime}>
            {formatTime(session.startsAt)}
            {sameDayEnd ? ` – ${formatTime(session.endsAt as string)}` : ''}
          </p>
        </div>

        <div className={styles.sessionAction}>
          {price === null ? (
            <span className={styles.notOnSale}>Chưa có hạng vé</span>
          ) : (
            <span className={styles.sessionPrice}>
              Từ <MoneyText amountVnd={price} strong />
            </span>
          )}
          {/* Suất đã đóng bán thì không còn nút: một nút "Chọn chỗ" ngay trên dòng
              "Đã hết hạn bán vé" chỉ khiến người đọc phải bấm thử mới biết. */}
          {closed ? null : notYetOpen ? (
            // Chưa tới giờ mở bán: nút vẫn hiện nhưng khoá, và dòng "Mở bán từ …" ngay bên dưới
            // nói vì sao. Ẩn hẳn nút thì khách không biết suất này rồi sẽ bán.
            <Button variant="primary" disabled aria-describedby={`sale-${session.id}`}>
              Chọn chỗ
            </Button>
          ) : (
            // `Link` mang style của nút thay vì `<Button onClick={router.push}>`: đây là một
            // điều hướng thật, nên nó phải mở được bằng Ctrl+click và chuột giữa, và phải hiện
            // đích ở thanh trạng thái. Một nút giả link lấy mất cả ba.
            <Link
              className={styles.sessionCta}
              href={`/booking/${session.id}?event=${encodeURIComponent(eventSlug)}`}
            >
              Chọn chỗ
            </Link>
          )}
        </div>
      </div>

      {notYetOpen || closed ? (
        <p className={styles.saleWindow} id={`sale-${session.id}`}>
          {notYetOpen
            ? `Mở bán từ ${formatDate(session.salesOpenAt as string)} · ${formatTime(session.salesOpenAt as string)}`
            : 'Đã hết hạn bán vé'}
        </p>
      ) : null}

      <TicketTiers tiers={session.tiers} defaultOpen={defaultOpen} />
    </li>
  );
}
