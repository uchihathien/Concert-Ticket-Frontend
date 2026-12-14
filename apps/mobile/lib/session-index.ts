import { getPublicEvent, listPublicEvents } from '@nexaticket/ts-sdk';
import { api } from './api';

/**
 * Suất diễn → sự kiện (tên, ngày giờ, địa điểm, ảnh).
 *
 * Vé và đơn hàng chỉ mang `eventSessionId`; không có endpoint "tra suất theo id". Cách web-customer
 * đang làm (lib/session-index.ts bên đó): lấy danh sách sự kiện công khai rồi chi tiết từng cái để
 * dựng bảng tra. Ở đây cache 5 phút trong bộ nhớ — mở tab Vé rồi sang Đơn hàng không tải lại.
 */
export interface SessionInfo {
  slug: string;
  eventTitle: string;
  startsAt: string;
  endsAt: string | null;
  venueName: string | null;
  city: string | null;
  posterUrl: string | null;
}

export type SessionIndex = Record<string, SessionInfo>;

const TTL_MS = 5 * 60 * 1000;
/** Trần cỡ trang của `GET /v1/events` — xin nhiều hơn cũng chỉ nhận 60. */
const PAGE_SIZE = 60;
/** Chặn vòng lặp vô hạn nếu backend trả sai `total`: 50 × 60 = 3.000 sự kiện. */
const MAX_PAGES = 50;
/** Số lời gọi chi tiết chạy cùng lúc — điện thoại trên 4G không nên mở 150 kết nối một lượt. */
const DETAIL_CONCURRENCY = 8;
let cached: { at: number; value: Promise<SessionIndex> } | null = null;

/**
 * Đọc HẾT các trang, không chỉ trang đầu.
 *
 * Bản cũ chỉ lấy 60 sự kiện đầu: vé của sự kiện thứ 61 trở đi hiện "Đang cập nhật" thay vì tên và
 * giờ diễn. Web từng có đúng lỗi này và đã sửa cùng cách (web-customer/src/lib/session-index.ts).
 */
async function listAllSlugs(): Promise<string[]> {
  const slugs: string[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await listPublicEvents(api, { page, size: PAGE_SIZE });
    slugs.push(...result.items.map((card) => card.slug));
    if (result.items.length < PAGE_SIZE || slugs.length >= result.total) break;
  }
  return slugs;
}

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = { status: 'fulfilled', value: await fn(items[index]) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function build(): Promise<SessionIndex> {
  const slugs = await listAllSlugs();
  const details = await mapLimited(slugs, DETAIL_CONCURRENCY, (slug) => getPublicEvent(api, slug));
  const index: SessionIndex = {};
  for (const result of details) {
    if (result.status !== 'fulfilled') continue;
    const event = result.value;
    for (const session of event.sessions) {
      index[session.id] = {
        slug: event.slug,
        eventTitle: event.title,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        venueName: event.venueName,
        city: event.city,
        posterUrl: event.posterUrl,
      };
    }
  }
  return index;
}

/** Không tải được thì trả bảng rỗng: màn vé/đơn vẫn hiện, chỉ thiếu tên sự kiện. */
export function loadSessionIndex(force = false): Promise<SessionIndex> {
  if (!force && cached && Date.now() - cached.at < TTL_MS) return cached.value;
  const value = build().catch(() => {
    cached = null;
    return {} as SessionIndex;
  });
  cached = { at: Date.now(), value };
  return value;
}

export function formatSessionTime(startsAt: string) {
  return new Intl.DateTimeFormat('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(startsAt));
}
