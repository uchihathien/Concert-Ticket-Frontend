import type { AdminEventDetail, AdminSession } from '@nexaticket/ts-sdk';
import { isoToVnLocal } from '@nexaticket/ui';

/**
 * Dự báo mức độ bán hết vé — phần logic thuần, không gọi mạng.
 *
 * Mô hình (LightGBM, research/forecast-data) học từ dữ liệu Ticketbox, nên nó chỉ biết đúng ba thể
 * loại và ba nhóm thành phố của Ticketbox. Ở đây quy đổi dữ liệu NexaTicket sang đúng định dạng
 * `POST /api/du-bao` của dịch vụ dự báo; dịch vụ tự tính đặc trưng bằng chính hàm lúc huấn luyện.
 *
 * Mô hình dự báo tỷ lệ GIÁ TRỊ các hạng vé bán hết, không phải số vé bán. Xác suất trả về là xác suất
 * đạt ngưỡng C/V; coi nó là xác suất hòa vốn chỉ đúng dưới giả định nêu trong bài báo.
 */

/** Danh mục NexaTicket → thể loại Ticketbox mà mô hình đã học. Ngoài ba mục này là ngoài phạm vi. */
const THE_LOAI_MO_HINH: Record<string, string> = {
  'nhac-song': 'Nhạc sống',
  'san-khau': 'Sân khấu & Nghệ thuật',
  'the-thao': 'Thể Thao',
};

export function forecastGenre(category: string): string | null {
  return THE_LOAI_MO_HINH[category] ?? null;
}

/** Nhóm thành phố đúng như lúc huấn luyện: TP. Hồ Chí Minh, Hà Nội, hoặc Khác. */
export function forecastCity(city: string): string {
  const folded = city
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();
  if (/ho chi minh|hcm|sai gon/.test(folded)) return 'TP. Hồ Chí Minh';
  if (/ha noi/.test(folded)) return 'Hà Nội';
  return 'Khác';
}

/** Doanh thu nếu bán hết mọi hạng vé của suất (giá × số chỗ), trước phí nền tảng và thuế. */
export function maxRevenueVnd(session: AdminSession): number {
  return session.ticketTypes.reduce((sum, type) => sum + type.priceVnd * type.capacity, 0);
}

export interface ForecastRequest {
  the_loai: string;
  thanh_pho: string;
  gia_min: number;
  gia_max: number;
  so_hang_ve: number;
  so_suat_su_kien: number;
  ngay_mo_ban: string;
  ngay_dien: string;
  gio_dien: string;
  chi_phi: number;
  doanh_thu_toi_da: number;
}

export interface ForecastResult {
  q10: number;
  q50: number;
  q90: number;
  nguong: number;
  xac_suat_dat_nguong: number;
  /** Tỷ lệ suất tham chiếu (tập kiểm tra) có xác suất đạt cùng ngưỡng thấp hơn; null nếu dịch vụ thiếu tham chiếu. */
  xep_hang: number | null;
  so_tham_chieu: number;
  canh_bao: string[];
}

/** Lý do một suất chưa dự báo được — hiện nguyên văn cho ban tổ chức. */
export type ForecastBlocker = 'NO_TICKET_TYPES' | 'NO_PAID_TICKETS' | 'NO_SALES_OPEN';

export const FORECAST_BLOCKER_LABEL: Record<ForecastBlocker, string> = {
  NO_TICKET_TYPES: 'Suất này chưa có hạng vé nào.',
  NO_PAID_TICKETS: 'Suất này chỉ có vé miễn phí — mô hình chỉ học từ vé có giá.',
  NO_SALES_OPEN: 'Suất này chưa có ngày mở bán.',
};

/**
 * Dựng yêu cầu dự báo cho một suất. Trả về lý do chặn nếu thiếu dữ liệu cần thiết.
 *
 * Giá thấp nhất chỉ tính hạng vé có giá: ở dữ liệu huấn luyện, `gia_min` là giá thấp nhất KHÁC 0.
 */
export function buildForecastRequest(
  event: AdminEventDetail,
  session: AdminSession,
  costVnd: number,
  revenueVnd: number,
): { request: ForecastRequest } | { blocker: ForecastBlocker } {
  if (session.ticketTypes.length === 0) return { blocker: 'NO_TICKET_TYPES' };
  const prices = session.ticketTypes.map((type) => type.priceVnd).filter((price) => price > 0);
  if (prices.length === 0) return { blocker: 'NO_PAID_TICKETS' };
  const salesOpen = isoToVnLocal(session.salesOpenAt);
  if (!salesOpen) return { blocker: 'NO_SALES_OPEN' };
  const starts = isoToVnLocal(session.startsAt);

  return {
    request: {
      // Danh mục ngoài phạm vi vẫn gửi đi: dịch vụ coi là thiếu thông tin và trả kèm cảnh báo.
      the_loai: forecastGenre(event.category) ?? event.category,
      thanh_pho: forecastCity(event.venue.city),
      gia_min: Math.min(...prices),
      gia_max: Math.max(...prices),
      so_hang_ve: session.ticketTypes.length,
      so_suat_su_kien: Math.max(event.sessions.length, 1),
      ngay_mo_ban: salesOpen.slice(0, 10),
      ngay_dien: starts.slice(0, 10),
      gio_dien: starts.slice(11, 16),
      chi_phi: costVnd,
      doanh_thu_toi_da: revenueVnd,
    },
  };
}

export type ForecastVerdict = 'HIGH' | 'MEDIUM' | 'LOW';

/**
 * Mức đánh giá theo XẾP HẠNG so với các suất tham chiếu, không theo con số xác suất.
 *
 * Xác suất suy ra từ phân vị đang cao hơn thực tế (bài báo, Hình 4), nên đặt mốc cố định như 30 %/60 %
 * trên chính con số đó là không có cơ sở. Xếp hạng chỉ cần thứ tự đúng — điều mô hình làm được (AUC
 * 0,78–0,82) — nên chia ba nhóm theo vị trí: một phần ba trên cùng, ở giữa, dưới cùng.
 */
export function forecastVerdict(rank: number): ForecastVerdict {
  if (rank >= 2 / 3) return 'HIGH';
  if (rank >= 1 / 3) return 'MEDIUM';
  return 'LOW';
}

export const VERDICT_LABEL: Record<ForecastVerdict, string> = {
  HIGH: 'Nhóm cao',
  MEDIUM: 'Nhóm giữa',
  LOW: 'Nhóm thấp',
};

/**
 * Độ chắc chắn của dự báo, đọc từ độ rộng khoảng 80%.
 *
 * Khoảng gần phủ cả 0 → 1 nghĩa là các suất có đặc điểm tương tự trong dữ liệu có kết quả rất khác
 * nhau — phải nói ra, vì một con số % đứng một mình trông chắc chắn hơn thực tế.
 */
export function forecastConfidence(q10: number, q90: number): 'LOW' | 'MEDIUM' | 'HIGH' {
  const width = q90 - q10;
  if (width >= 0.7) return 'LOW';
  if (width >= 0.4) return 'MEDIUM';
  return 'HIGH';
}

/** Gọi qua route nội bộ của web-admin; dịch vụ dự báo không mở thẳng cho trình duyệt. */
export async function requestForecast(request: ForecastRequest): Promise<ForecastResult> {
  const response = await fetch('/api/du-bao', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const body = (await response.json().catch(() => null)) as
    | (Partial<ForecastResult> & { loi?: string })
    | null;
  if (!response.ok || !body || body.loi) {
    throw new Error(body?.loi ?? 'Dịch vụ dự báo không phản hồi.');
  }
  return body as ForecastResult;
}
