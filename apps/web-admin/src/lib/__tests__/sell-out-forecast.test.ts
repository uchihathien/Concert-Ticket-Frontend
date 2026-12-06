import type { AdminEventDetail, AdminSession } from '@nexaticket/ts-sdk';
import { describe, expect, it } from 'vitest';
import { masterData } from '../../components/__tests__/event-master-fixture';
import {
  buildForecastRequest,
  forecastCity,
  forecastConfidence,
  forecastGenre,
  forecastVerdict,
  maxRevenueVnd,
} from '../sell-out-forecast';

function eventWith(session: Partial<AdminSession>, extra: Partial<AdminEventDetail> = {}) {
  const base = masterData().event;
  return { ...base, ...extra, sessions: [{ ...base.sessions[0]!, ...session }] } as AdminEventDetail;
}

const TICKETS: AdminSession['ticketTypes'] = [
  { id: 't1', venueZoneId: 'z1', zoneCode: 'A', zoneName: 'Khu A', name: 'VIP', priceVnd: 2_000_000, capacity: 100 },
  { id: 't2', venueZoneId: 'z2', zoneCode: 'B', zoneName: 'Khu B', name: 'Thường', priceVnd: 500_000, capacity: 400 },
  { id: 't3', venueZoneId: 'z3', zoneCode: 'C', zoneName: 'Khu C', name: 'Mời', priceVnd: 0, capacity: 50 },
];

describe('quy đổi sang dữ liệu mô hình', () => {
  it('chỉ ba danh mục có trong dữ liệu Ticketbox được quy đổi', () => {
    expect(forecastGenre('nhac-song')).toBe('Nhạc sống');
    expect(forecastGenre('san-khau')).toBe('Sân khấu & Nghệ thuật');
    expect(forecastGenre('the-thao')).toBe('Thể Thao');
    expect(forecastGenre('hoi-thao')).toBeNull();
  });

  it('nhóm thành phố không phụ thuộc cách viết', () => {
    expect(forecastCity('TP. Hồ Chí Minh')).toBe('TP. Hồ Chí Minh');
    expect(forecastCity('Ho Chi Minh City')).toBe('TP. Hồ Chí Minh');
    expect(forecastCity('Sài Gòn')).toBe('TP. Hồ Chí Minh');
    expect(forecastCity('Hà Nội')).toBe('Hà Nội');
    expect(forecastCity('Đà Nẵng')).toBe('Khác');
  });

  it('doanh thu tối đa là tổng giá × số chỗ', () => {
    expect(maxRevenueVnd({ ...masterData().event.sessions[0]!, ticketTypes: TICKETS })).toBe(400_000_000);
  });
});

describe('buildForecastRequest', () => {
  it('lấy giá, số hạng vé và ngày giờ theo giờ Việt Nam', () => {
    // 13:00Z = 20:00 ngày 14/06 giờ Việt Nam; 17:30Z ngày 31/05 = 00:30 ngày 01/06.
    const event = eventWith({ ticketTypes: TICKETS, salesOpenAt: '2026-05-31T17:30:00Z' });
    const built = buildForecastRequest(event, event.sessions[0]!, 300_000_000, 400_000_000);
    expect(built).toEqual({
      request: {
        the_loai: 'Nhạc sống',
        thanh_pho: 'Hà Nội',
        gia_min: 500_000, // bỏ qua vé miễn phí
        gia_max: 2_000_000,
        so_hang_ve: 3,
        so_suat_su_kien: 1,
        ngay_mo_ban: '2026-06-01',
        ngay_dien: '2026-06-14',
        gio_dien: '20:00',
        chi_phi: 300_000_000,
        doanh_thu_toi_da: 400_000_000,
      },
    });
  });

  it('báo lý do khi suất chưa đủ dữ liệu để dự báo', () => {
    const open = '2026-05-01T03:00:00Z';
    const none = eventWith({ ticketTypes: [], salesOpenAt: open });
    expect(buildForecastRequest(none, none.sessions[0]!, 1, 1)).toEqual({ blocker: 'NO_TICKET_TYPES' });
    const free = eventWith({ ticketTypes: [TICKETS[2]!], salesOpenAt: open });
    expect(buildForecastRequest(free, free.sessions[0]!, 1, 1)).toEqual({ blocker: 'NO_PAID_TICKETS' });
    const noOpen = eventWith({ ticketTypes: TICKETS, salesOpenAt: null });
    expect(buildForecastRequest(noOpen, noOpen.sessions[0]!, 1, 1)).toEqual({ blocker: 'NO_SALES_OPEN' });
  });

  it('danh mục ngoài phạm vi vẫn gửi đi để dịch vụ trả kèm cảnh báo', () => {
    const event = eventWith({ ticketTypes: TICKETS, salesOpenAt: '2026-05-01T03:00:00Z' }, { category: 'hoi-thao' });
    const built = buildForecastRequest(event, event.sessions[0]!, 1, 1);
    expect('request' in built && built.request.the_loai).toBe('hoi-thao');
  });
});

describe('diễn giải kết quả cho ban tổ chức', () => {
  it('mức đánh giá theo vị trí xếp hạng', () => {
    // Theo vị trí xếp hạng: một phần ba trên cùng, ở giữa, dưới cùng.
    expect(forecastVerdict(0.9)).toBe('HIGH');
    expect(forecastVerdict(2 / 3)).toBe('HIGH');
    expect(forecastVerdict(0.6)).toBe('MEDIUM');
    expect(forecastVerdict(1 / 3)).toBe('MEDIUM');
    expect(forecastVerdict(0.2)).toBe('LOW');
  });

  it('khoảng gần phủ trọn 0 → 1 thì độ chắc chắn thấp', () => {
    expect(forecastConfidence(0.02, 1)).toBe('LOW');
    expect(forecastConfidence(0.3, 0.8)).toBe('MEDIUM');
    expect(forecastConfidence(0.4, 0.6)).toBe('HIGH');
  });
});
