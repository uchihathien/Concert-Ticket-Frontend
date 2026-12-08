import { listPublicEvents } from '@nexaticket/ts-sdk';
import {
  CategoryChips,
  EVENT_CATEGORY_FILTERS,
  EmptyState,
  EventCard,
  eventCategoryLabel,
  formatDate,
  quickFilterParams,
} from '@nexaticket/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { FilterSidebar } from '@/components/FilterSidebar';
import { SavableCard } from '@/components/SaveEventButton';
import { serverApi } from '@/lib/server-api';
// Phần đầu trang, thanh chip và phân trang dùng NGUYÊN style của trang thật: bản xem trước chỉ
// đổi bề rộng và lưới, không đổi kiểu chữ hay khoảng cách dọc.
import base from '../events.module.css';
import styles from './full-bleed.module.css';

/**
 * BẢN XEM TRƯỚC — trang Sự kiện trải hết bề ngang màn hình.
 *
 * Cùng dữ liệu, cùng bộ lọc, cùng thẻ sự kiện với `/events`; chỉ khác bố cục. Logic dưới đây chép
 * từ `../page.tsx` và chỉ khác một chỗ: link lọc và phân trang trỏ về CHÍNH route này, để bấm lọc
 * khi đang xem trước không bị đá về trang thật.
 *
 * Duyệt xong thì chuyển `full-bleed.module.css` vào trang thật, chuyển khối "BẢN XEM TRƯỚC
 * FULL-BLEED" trong `site.module.css` thành luật mặc định, rồi xoá cả thư mục này. Không duyệt thì
 * chỉ cần xoá thư mục này và khối đó.
 *
 * `data-layout="full-bleed"` trên `<main>` là công tắc cho header: xem khối tương ứng trong
 * `components/site.module.css`.
 */

export const metadata: Metadata = {
  title: 'Sự kiện (xem trước bố cục) — NexaTicket',
  // Trang thử bố cục, không phải nội dung: không để máy tìm kiếm lập chỉ mục một bản sao của /events.
  robots: { index: false, follow: false },
};

export const revalidate = 120;

const PAGE_SIZE = 24;
const BASE_PATH = '/events/full-bleed-demo';

export default async function EventsFullBleedDemoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const read = (key: string, fallback: string) =>
    typeof params[key] === 'string' ? (params[key] as string) : fallback;

  const category = read('category', 'all');
  const query = read('q', '');
  const city = read('city', 'all');
  const when = read('when', 'all');
  const price = read('price', 'all');
  const page = Math.max(0, Number.parseInt(read('page', '0'), 10) || 0);

  const result = await listPublicEvents(serverApi, {
    ...(query ? { query } : {}),
    ...(category !== 'all' ? { category } : {}),
    ...(city !== 'all' ? { city } : {}),
    ...quickFilterParams(when, price),
    page,
    size: PAGE_SIZE,
  });

  const items = result.items;
  const total = result.total;
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);

  const linkWith = (patch: Record<string, string | number>) => {
    const next = new URLSearchParams();
    const merged = { q: query, category, city, when, price, page, ...patch };
    if (merged.q) next.set('q', String(merged.q));
    if (merged.category !== 'all') next.set('category', String(merged.category));
    if (merged.city !== 'all') next.set('city', String(merged.city));
    if (merged.when !== 'all') next.set('when', String(merged.when));
    if (merged.price !== 'all') next.set('price', String(merged.price));
    if (Number(merged.page) > 0) next.set('page', String(merged.page));
    const search = next.toString();
    return search ? `${BASE_PATH}?${search}` : BASE_PATH;
  };

  const filtered =
    Boolean(query) || category !== 'all' || city !== 'all' || when !== 'all' || price !== 'all';

  return (
    <main className={styles.page} data-layout="full-bleed">
      <div className={base.head}>
        <h1 className={base.title}>{query ? `Kết quả cho “${query}”` : 'Sự kiện'}</h1>
        <p className={base.count}>{total === 0 ? 'Không có sự kiện nào' : `${total} sự kiện`}</p>
      </div>

      <CategoryChips
        className={base.chips}
        items={[...EVENT_CATEGORY_FILTERS]}
        activeValue={category}
        hrefFor={(value) => linkWith({ category: value, page: 0 })}
      />

      <div className={styles.layout}>
        <FilterSidebar
          when={when}
          price={price}
          city={city}
          cities={result.cities}
          linkWith={linkWith}
          filtered={filtered}
        />

        <div className={base.results}>
          {items.length === 0 ? (
            <EmptyState
              title="Không tìm thấy sự kiện nào"
              description="Thử bỏ bớt từ khoá, nới khoảng thời gian, hoặc chọn thành phố khác."
            />
          ) : (
            <>
              <div className={styles.grid}>
                {items.map((event) => (
                  <SavableCard key={event.slug} slug={event.slug} title={event.title}>
                    <EventCard
                      href={`/events/${event.slug}`}
                      title={event.title}
                      tag={eventCategoryLabel(event.category)}
                      dateLabel={
                        event.nextSessionAt ? formatDate(event.nextSessionAt) : 'Chưa có suất'
                      }
                      venueLabel={event.venueName ?? event.city ?? '—'}
                      fromPriceVnd={event.fromPriceVnd}
                      imageUrl={event.posterUrl ?? undefined}
                      coverSeed={event.slug}
                    />
                  </SavableCard>
                ))}
              </div>

              {lastPage > 0 ? (
                <nav className={base.pager} aria-label="Phân trang">
                  {page > 0 ? (
                    <Link href={linkWith({ page: page - 1 })}>← Trang trước</Link>
                  ) : (
                    <span />
                  )}
                  <span className={base.pagerStatus}>
                    Trang {page + 1} / {lastPage + 1}
                  </span>
                  {page < lastPage ? (
                    <Link href={linkWith({ page: page + 1 })}>Trang sau →</Link>
                  ) : (
                    <span />
                  )}
                </nav>
              ) : null}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
