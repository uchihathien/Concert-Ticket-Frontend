import { getPublicEvent, listPublicEvents, type PublicEventDetail } from '@nexaticket/ts-sdk';
import { cache } from 'react';
import { serverApi } from './server-api';

/**
 * Tra ngược từ `eventSessionId` về sự kiện.
 *
 * Vì sao phải có: `GET /v1/me/tickets` chỉ trả `eventSessionId`, không có tên sự kiện, ngày diễn
 * hay địa điểm — ticketing-service không biết những thứ đó. Không tra ngược thì ví vé của khách
 * là một danh sách UUID.
 *
 * Cách làm hiện tại tốn kém một cách lộ liễu: lấy danh sách sự kiện đang bán rồi gọi tiếp trang
 * chi tiết của TỪNG sự kiện, vì endpoint danh sách không trả `sessions`. Chấp nhận được ở quy mô
 * hiện tại (vài trăm sự kiện, gọi song song, cache 5 phút), nhưng nó tăng tuyến tính theo số sự kiện.
 *
 * Việc cần báo cho phía backend, không tự sửa được ở đây:
 *   1. `TicketView` nên mang sẵn tên sự kiện và giờ diễn — đó là thứ MỌI client đều phải tra.
 *   2. Hoặc mở một endpoint tra nhiều suất một lần, kiểu `GET /v1/sessions?ids=a,b,c`.
 */
export interface SessionInfo {
  slug: string;
  eventTitle: string;
  startsAt: string;
  endsAt: string | null;
  /** Khung bán — để trang chọn chỗ chặn suất đã đóng bán trước khi khách kịp chọn vé. */
  salesOpenAt: string | null;
  salesCloseAt: string | null;
  tierCount: number;
  venueName: string | null;
  city: string | null;
  posterUrl: string | null;
}

export type SessionIndex = Record<string, SessionInfo>;

/** Backend chặn trần `size` ở 60. */
const MAX_PAGE_SIZE = 60;
/** Chặn trên số trang đọc — tránh vòng lặp dài nếu backend trả `total` sai. */
const MAX_PAGES = 50;

/** Bảng tra giữ lại giữa các request bao lâu. Suất mới lên sàn trễ tối đa chừng này. */
const INDEX_TTL_MS = 5 * 60_000;
let memo: { at: number; index: Promise<SessionIndex> } | null = null;

/**
 * `cache()` gộp mọi lời gọi trong CÙNG một request thành một lượt tải; `memo` giữ kết quả GIỮA các
 * request trong 5 phút. Không có nó thì mỗi lần mở ví vé là vài trăm lượt gọi catalog — chậm, và
 * đủ để cạn hạn mức của gateway.
 */
export const loadSessionIndex = cache((): Promise<SessionIndex> => {
  const now = Date.now();
  if (memo && now - memo.at < INDEX_TTL_MS) return memo.index;
  const index = buildSessionIndex();
  memo = { at: now, index };
  // Bảng rỗng (catalog đang hỏng) thì không giữ — lần sau thử lại ngay.
  void index.then((built) => {
    if (Object.keys(built).length === 0 && memo?.index === index) memo = null;
  });
  return index;
});

async function buildSessionIndex(): Promise<SessionIndex> {
  // Đọc HẾT các trang. Trước đây chỉ đọc trang đầu (60 sự kiện): từ khi catalog vượt con số đó,
  // mọi suất của sự kiện nằm ngoài trang đầu tra ra "không có" — bấm "Mua vé" ra 404, và vé đã mua
  // trong ví mất tên sự kiện.
  const slugs: string[] = [];
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await listPublicEvents(serverApi, { page, size: MAX_PAGE_SIZE });
      slugs.push(...result.items.map((card) => card.slug));
      if (result.items.length < MAX_PAGE_SIZE || slugs.length >= result.total) break;
    }
  } catch {
    // Catalog hỏng thì ví vé vẫn phải mở được — vé là thứ khách cần ở cửa vào, còn tên sự kiện
    // chỉ là thứ cho dễ đọc. Trả phần đã đọc được và để màn hình hiện phần nó biết.
  }

  const details = await Promise.allSettled(slugs.map((slug) => getPublicEvent(serverApi, slug)));

  const index: SessionIndex = {};
  for (const result of details) {
    if (result.status !== 'fulfilled') continue;
    Object.assign(index, sessionsOf(result.value));
  }

  return index;
}

/**
 * Tra MỘT suất. Có `eventSlug` (link từ trang sự kiện mang theo) thì chỉ hỏi đúng sự kiện đó — một
 * lượt gọi thay vì đọc cả catalog. Slug sai, thiếu, hay suất không thuộc sự kiện ấy thì lùi về bảng
 * tra đầy đủ, để link cũ hay link tự gõ vẫn mở được.
 */
export async function findSession(
  sessionId: string,
  eventSlug?: string,
): Promise<SessionInfo | undefined> {
  if (eventSlug) {
    try {
      const hit = sessionsOf(await getPublicEvent(serverApi, eventSlug))[sessionId];
      if (hit) return hit;
    } catch {
      // Rơi xuống đường đầy đủ bên dưới.
    }
  }
  return (await loadSessionIndex())[sessionId];
}

function sessionsOf(event: PublicEventDetail): SessionIndex {
  const index: SessionIndex = {};
  for (const session of event.sessions) {
    index[session.id] = {
      slug: event.slug,
      eventTitle: event.title,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      salesOpenAt: session.salesOpenAt,
      salesCloseAt: session.salesCloseAt,
      tierCount: session.tiers.length,
      venueName: event.venueName,
      city: event.city,
      posterUrl: event.posterUrl,
    };
  }
  return index;
}
