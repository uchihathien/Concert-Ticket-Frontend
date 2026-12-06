import { listPublicEvents, type PublicEventCard } from '@nexaticket/ts-sdk';
import type { MetadataRoute } from 'next';
import { serverApi } from '@/lib/server-api';
import { SITE_URL } from '@/lib/site';

/** Tạo lại mỗi giờ: sự kiện mới lên sàn vào sitemap trong vòng một giờ là đủ. */
export const revalidate = 3600;

/** Trần `size` của backend. */
const PAGE_SIZE = 60;
/** Chặn trên số trang đọc — tránh vòng lặp dài nếu backend trả `total` sai. */
const MAX_PAGES = 50;

async function allEvents(): Promise<PublicEventCard[]> {
  const events: PublicEventCard[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await listPublicEvents(serverApi, { page, size: PAGE_SIZE });
    events.push(...result.items);
    if (result.items.length < PAGE_SIZE || events.length >= result.total) break;
  }
  return events;
}

/**
 * Sitemap: các trang tĩnh + mọi sự kiện đang bán.
 *
 * Backend hỏng thì vẫn trả phần tĩnh thay vì ném lỗi — một sitemap thiếu sự kiện trong một giờ còn
 * hơn một sitemap 500 khiến công cụ tìm kiếm bỏ qua cả site.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'hourly', priority: 1 },
    { url: `${SITE_URL}/events`, lastModified: now, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${SITE_URL}/support`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${SITE_URL}/terms`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
  ];

  let events: PublicEventCard[] = [];
  try {
    events = await allEvents();
  } catch {
    events = [];
  }

  return [
    ...staticPages,
    ...events.map((event) => ({
      url: `${SITE_URL}/events/${event.slug}`,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
  ];
}
