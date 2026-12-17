/**
 * Trạng thái bán vé của suất diễn và sự kiện — MỘT quy tắc cho mọi chỗ có nút mua.
 *
 * Trước đây mỗi chỗ tự so giờ theo cách riêng: trang chi tiết so `salesCloseAt`, khối sơ đồ không
 * so gì (nút "Đặt vé ngay" dẫn thẳng vào suất đã đóng bán), thẻ sự kiện chỉ biết "đã diễn ra".
 * Hai chỗ trên cùng một màn hình bất đồng về việc còn mua được hay không thì khách tin chỗ sai.
 *
 * <h3>Thứ tự ưu tiên</h3>
 *
 *   ENDED (đã qua giờ kết thúc) → LIVE (đã tới giờ diễn) → SALES_CLOSED (đã tới mốc đóng bán)
 *   → NOT_OPEN (chưa tới mốc mở bán) → NO_TIERS (chưa có hạng vé) → CLOSING_SOON / ON_SALE.
 *
 * <h3>Mốc đóng bán hiệu lực</h3>
 *
 * `min(salesCloseAt, startsAt)`: suất đang diễn không nhận đặt vé mới, kể cả khi ban tổ chức khai
 * mốc đóng bán sau giờ diễn. Không có `salesCloseAt` thì đóng đúng giờ diễn. Đây chỉ là phần HIỂN
 * THỊ — quyền giữ chỗ do inventory-service quyết (`SALES_CLOSED`), giao diện không bao giờ là
 * lớp chặn duy nhất.
 *
 * <h3>Giờ kết thúc</h3>
 *
 * Suất không khai `endsAt` coi như kéo dài {@link SESSION_FALLBACK_DURATION_MS} — cùng giá trị
 * ticketing-service dùng để đóng cổng soát vé (`GateWindow`), để "Đang diễn ra" trên web khớp với
 * lúc cổng còn nhận khách.
 */

export type SaleStatus =
  /** Sự kiện chưa có suất nào. */
  | 'NO_SESSIONS'
  /** Có suất, nhưng chưa có hạng vé nào để bán. */
  | 'NO_TIERS'
  | 'NOT_OPEN'
  | 'ON_SALE'
  | 'CLOSING_SOON'
  | 'SALES_CLOSED'
  | 'LIVE'
  | 'ENDED'
  /** Chỉ biết được khi có số chỗ còn lại (trang chọn chỗ). */
  | 'SOLD_OUT'
  /** Suất bị ban tổ chức dừng bán. API công khai gỡ hẳn suất đó, nên hiếm khi tới tay giao diện. */
  | 'CANCELLED';

/** Những gì cần để tính trạng thái — đúng các trường của `PublicSession`. */
export interface SaleWindow {
  startsAt: string;
  endsAt?: string | null;
  salesOpenAt?: string | null;
  salesCloseAt?: string | null;
  /** Số hạng vé. Bỏ trống = không biết, coi như có. */
  tierCount?: number;
}

/** Còn dưới chừng này tới mốc đóng bán thì báo "Sắp đóng bán". */
export const CLOSING_SOON_MS = 24 * 60 * 60_000;

/** Suất không khai giờ kết thúc thì coi như kéo dài chừng này (khớp `GateWindow` của backend). */
export const SESSION_FALLBACK_DURATION_MS = 6 * 60 * 60_000;

function time(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/** Các mốc đã quy đổi ra mili-giây. `null` khi không đọc được giờ diễn. */
export function saleTimes(session: SaleWindow): {
  opensAt: number | null;
  closesAt: number;
  startsAt: number;
  endsAt: number;
} | null {
  const startsAt = time(session.startsAt);
  if (startsAt === null) return null;
  const declaredClose = time(session.salesCloseAt);
  const closesAt = declaredClose === null ? startsAt : Math.min(declaredClose, startsAt);
  const endsAt = time(session.endsAt) ?? startsAt + SESSION_FALLBACK_DURATION_MS;
  return { opensAt: time(session.salesOpenAt), closesAt, startsAt, endsAt };
}

export function sessionSaleStatus(session: SaleWindow, now: number = Date.now()): SaleStatus {
  const times = saleTimes(session);
  // Không đọc được giờ diễn thì không dám nói là đang bán.
  if (!times) return 'SALES_CLOSED';
  if (now >= times.endsAt) return 'ENDED';
  if (now >= times.startsAt) return 'LIVE';
  if (now >= times.closesAt) return 'SALES_CLOSED';
  if (times.opensAt !== null && now < times.opensAt) return 'NOT_OPEN';
  if (session.tierCount === 0) return 'NO_TIERS';
  return times.closesAt - now <= CLOSING_SOON_MS ? 'CLOSING_SOON' : 'ON_SALE';
}

/** Chỉ hai trạng thái này được phép hiện nút mua. */
export function isPurchasable(status: SaleStatus): boolean {
  return status === 'ON_SALE' || status === 'CLOSING_SOON';
}

export function isSessionPurchasable(session: SaleWindow, now: number = Date.now()): boolean {
  return isPurchasable(sessionSaleStatus(session, now));
}

/**
 * Trạng thái của cả sự kiện, gộp từ các suất: còn suất mua được thì sự kiện "đang mở bán" — nhiều
 * suất mà một suất đã đóng không có nghĩa là sự kiện ngừng bán.
 */
export function eventSaleStatus(
  sessions: readonly SaleWindow[],
  now: number = Date.now(),
): SaleStatus {
  if (sessions.length === 0) return 'NO_SESSIONS';
  const statuses = sessions.map((session) => sessionSaleStatus(session, now));
  const order: SaleStatus[] = [
    'ON_SALE',
    'CLOSING_SOON',
    'NOT_OPEN',
    'LIVE',
    'SALES_CLOSED',
    'NO_TIERS',
    'SOLD_OUT',
    'CANCELLED',
    'ENDED',
  ];
  // "Đang mở bán" thắng "Sắp đóng bán": còn một suất bán thong thả thì không giục khách.
  for (const candidate of order) {
    if (statuses.includes(candidate)) return candidate;
  }
  return 'ENDED';
}

/**
 * Mốc gần nhất (sau `now`) mà trạng thái của ít nhất một suất sẽ đổi — để giao diện tự cập nhật
 * đúng lúc thay vì đợi khách tải lại trang. `null` khi không còn mốc nào.
 */
export function nextSaleBoundary(
  sessions: readonly SaleWindow[],
  now: number = Date.now(),
): number | null {
  let next: number | null = null;
  for (const session of sessions) {
    const times = saleTimes(session);
    if (!times) continue;
    const marks = [
      times.opensAt,
      times.closesAt - CLOSING_SOON_MS,
      times.closesAt,
      times.startsAt,
      times.endsAt,
    ];
    for (const mark of marks) {
      if (mark !== null && mark > now && (next === null || mark < next)) next = mark;
    }
  }
  return next;
}

export const SALE_STATUS_LABEL: Record<SaleStatus, string> = {
  NO_SESSIONS: 'Chưa có suất',
  NO_TIERS: 'Sắp mở bán',
  NOT_OPEN: 'Sắp mở bán',
  ON_SALE: 'Đang mở bán',
  CLOSING_SOON: 'Sắp đóng bán',
  SALES_CLOSED: 'Đã đóng bán',
  LIVE: 'Đang diễn ra',
  ENDED: 'Đã kết thúc',
  SOLD_OUT: 'Hết vé',
  CANCELLED: 'Đã hủy',
};

export type SaleStatusTone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger';

export const SALE_STATUS_TONE: Record<SaleStatus, SaleStatusTone> = {
  NO_SESSIONS: 'neutral',
  NO_TIERS: 'neutral',
  NOT_OPEN: 'accent',
  ON_SALE: 'success',
  CLOSING_SOON: 'warn',
  SALES_CLOSED: 'neutral',
  LIVE: 'warn',
  ENDED: 'neutral',
  SOLD_OUT: 'danger',
  CANCELLED: 'danger',
};

/**
 * Câu giải thích vì sao không mua được — hiện ngay chỗ lẽ ra là nút mua. `null` khi đang bán.
 *
 * `formatOpen` định dạng mốc mở bán; truyền từ nơi gọi để file này không phụ thuộc múi giờ.
 */
export function saleStatusMessage(
  status: SaleStatus,
  session?: SaleWindow,
  formatOpen?: (iso: string) => string,
): string | null {
  switch (status) {
    case 'ON_SALE':
    case 'CLOSING_SOON':
      return null;
    case 'NOT_OPEN':
      return session?.salesOpenAt && formatOpen
        ? `Mở bán từ ${formatOpen(session.salesOpenAt)}.`
        : 'Suất diễn này chưa mở bán vé.';
    case 'NO_TIERS':
      return 'Suất diễn này chưa có hạng vé để bán.';
    case 'SALES_CLOSED':
      return 'Suất diễn này đã đóng bán vé.';
    case 'LIVE':
      return 'Suất diễn đang diễn ra, không nhận đặt vé mới.';
    case 'ENDED':
      return 'Suất diễn đã kết thúc.';
    case 'SOLD_OUT':
      return 'Suất diễn này đã bán hết vé.';
    case 'CANCELLED':
      return 'Suất diễn này đã bị hủy.';
    case 'NO_SESSIONS':
      return 'Sự kiện chưa có suất diễn nào.';
  }
}

/**
 * Trạng thái của THẺ sự kiện, cùng thứ tự ưu tiên với {@link eventSaleStatus}: còn suất đang bán
 * → đang/sắp đóng bán; không thì có suất sắp mở bán → sắp mở bán; không thì có suất đang diễn →
 * đang diễn ra; còn suất chưa diễn → đã đóng bán; hết → đã kết thúc.
 *
 * Backend cũ không trả khung bán (`salesOpenUntil` là `undefined`): khi đó chỉ biết được "đã kết
 * thúc", mọi trạng thái khác là `null` — không đoán.
 */
export function cardSaleStatus(
  card: {
    nextSessionAt?: string | null;
    sessionCount?: number | null;
    salesOpenUntil?: string | null;
    nextSalesOpenAt?: string | null;
    liveUntil?: string | null;
  },
  now: number = Date.now(),
): SaleStatus | null {
  const count = card.sessionCount ?? 0;
  if (count === 0) return 'NO_SESSIONS';
  if (card.salesOpenUntil === undefined) {
    return card.nextSessionAt ? null : 'ENDED';
  }
  const openUntil = time(card.salesOpenUntil);
  if (openUntil !== null && openUntil > now) {
    return openUntil - now <= CLOSING_SOON_MS ? 'CLOSING_SOON' : 'ON_SALE';
  }
  const opensAt = time(card.nextSalesOpenAt);
  if (opensAt !== null && opensAt > now) return 'NOT_OPEN';
  const liveUntil = time(card.liveUntil);
  if (liveUntil !== null && liveUntil > now) return 'LIVE';
  const next = time(card.nextSessionAt);
  if (next !== null && next > now) return 'SALES_CLOSED';
  return 'ENDED';
}
