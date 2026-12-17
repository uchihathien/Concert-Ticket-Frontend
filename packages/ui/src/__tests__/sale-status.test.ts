import { describe, expect, it } from 'vitest';
import {
  CLOSING_SOON_MS,
  cardSaleStatus,
  eventSaleStatus,
  isSessionPurchasable,
  nextSaleBoundary,
  saleStatusMessage,
  sessionSaleStatus,
} from '../sale-status';

const H = 60 * 60_000;
const D = 24 * H;
const start = Date.parse('2026-12-20T12:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

/** Suất 19h, kết thúc 22h, mở bán trước 30 ngày, đóng bán trước 30 phút. */
const session = {
  startsAt: iso(start),
  endsAt: iso(start + 3 * H),
  salesOpenAt: iso(start - 30 * D),
  salesCloseAt: iso(start - 30 * 60_000),
  tierCount: 2,
};

describe('sessionSaleStatus', () => {
  it('chưa tới mốc mở bán: NOT_OPEN', () => {
    expect(sessionSaleStatus(session, start - 31 * D)).toBe('NOT_OPEN');
  });

  it('đúng mốc mở bán: đã mở', () => {
    expect(sessionSaleStatus(session, start - 30 * D)).toBe('ON_SALE');
  });

  it('còn hơn 24 giờ tới mốc đóng: ON_SALE', () => {
    expect(sessionSaleStatus(session, start - 2 * D)).toBe('ON_SALE');
  });

  it('còn dưới 24 giờ tới mốc đóng: CLOSING_SOON, vẫn mua được', () => {
    const now = start - 30 * 60_000 - CLOSING_SOON_MS + 1;
    expect(sessionSaleStatus(session, now)).toBe('CLOSING_SOON');
    expect(isSessionPurchasable(session, now)).toBe(true);
  });

  it('một mili-giây trước mốc đóng vẫn mua được, đúng mốc thì không (khớp inventory: now < close)', () => {
    const close = start - 30 * 60_000;
    expect(isSessionPurchasable(session, close - 1)).toBe(true);
    expect(sessionSaleStatus(session, close)).toBe('SALES_CLOSED');
    expect(isSessionPurchasable(session, close)).toBe(false);
  });

  it('đã tới giờ diễn: LIVE', () => {
    expect(sessionSaleStatus(session, start + H)).toBe('LIVE');
  });

  it('qua giờ kết thúc: ENDED', () => {
    expect(sessionSaleStatus(session, start + 3 * H)).toBe('ENDED');
  });

  it('mốc đóng bán khai SAU giờ diễn vẫn không cho mua khi suất đang diễn', () => {
    const late = { ...session, salesCloseAt: iso(start + 2 * H) };
    expect(sessionSaleStatus(late, start + 10 * 60_000)).toBe('LIVE');
    expect(isSessionPurchasable(late, start + 10 * 60_000)).toBe(false);
  });

  it('không khai mốc đóng bán: đóng đúng giờ diễn', () => {
    const open = { ...session, salesCloseAt: null };
    expect(isSessionPurchasable(open, start - 1)).toBe(true);
    expect(sessionSaleStatus(open, start)).toBe('LIVE');
  });

  it('không khai giờ kết thúc: coi như kéo dài 6 giờ', () => {
    const noEnd = { ...session, endsAt: null };
    expect(sessionSaleStatus(noEnd, start + 5 * H)).toBe('LIVE');
    expect(sessionSaleStatus(noEnd, start + 6 * H)).toBe('ENDED');
  });

  it('chưa có hạng vé: không bán', () => {
    expect(sessionSaleStatus({ ...session, tierCount: 0 }, start - 2 * D)).toBe('NO_TIERS');
  });

  it('giờ diễn hỏng: không dám nói là đang bán', () => {
    expect(isSessionPurchasable({ startsAt: 'không phải ngày' }, start)).toBe(false);
  });
});

describe('eventSaleStatus', () => {
  const second = {
    ...session,
    startsAt: iso(start + 7 * D),
    endsAt: iso(start + 7 * D + 3 * H),
    salesCloseAt: iso(start + 7 * D - 30 * 60_000),
  };

  it('nhiều suất: suất đầu đang diễn, suất sau còn bán → sự kiện đang mở bán', () => {
    expect(eventSaleStatus([session, second], start + H)).toBe('ON_SALE');
  });

  it('mọi suất đã qua: ENDED', () => {
    expect(eventSaleStatus([session, second], start + 8 * D)).toBe('ENDED');
  });

  it('suất duy nhất đã đóng bán nhưng chưa diễn: SALES_CLOSED, không phải "Đã kết thúc"', () => {
    expect(eventSaleStatus([session], start - 10 * 60_000)).toBe('SALES_CLOSED');
  });

  it('không có suất: NO_SESSIONS', () => {
    expect(eventSaleStatus([], start)).toBe('NO_SESSIONS');
  });
});

describe('nextSaleBoundary', () => {
  it('trả mốc đổi trạng thái gần nhất', () => {
    const close = start - 30 * 60_000;
    expect(nextSaleBoundary([session], close - 5 * 60_000)).toBe(close);
    expect(nextSaleBoundary([session], close)).toBe(start);
    expect(nextSaleBoundary([session], start)).toBe(start + 3 * H);
  });

  it('không còn mốc nào: null', () => {
    expect(nextSaleBoundary([session], start + 10 * H)).toBeNull();
  });
});

describe('saleStatusMessage', () => {
  it('đang bán: không có câu chặn', () => {
    expect(saleStatusMessage('ON_SALE')).toBeNull();
  });
  it('đã đóng bán', () => {
    expect(saleStatusMessage('SALES_CLOSED')).toBe('Suất diễn này đã đóng bán vé.');
  });
  it('chưa mở bán kèm mốc', () => {
    expect(saleStatusMessage('NOT_OPEN', session, () => '20/11 19:00')).toBe(
      'Mở bán từ 20/11 19:00.',
    );
  });
});

describe('cardSaleStatus', () => {
  const now = start - 2 * D;
  const base = {
    nextSessionAt: iso(start),
    sessionCount: 1,
    nextSalesOpenAt: null,
    liveUntil: null,
  };

  it('backend có khung bán: đang bán còn xa mốc đóng → ON_SALE', () => {
    expect(cardSaleStatus({ ...base, salesOpenUntil: iso(start - 30 * 60_000) }, now)).toBe(
      'ON_SALE',
    );
  });
  it('dưới 24 giờ tới mốc đóng → CLOSING_SOON', () => {
    expect(cardSaleStatus({ ...base, salesOpenUntil: iso(now + H) }, now)).toBe('CLOSING_SOON');
  });
  it('chưa có suất đang bán, có suất sắp mở → NOT_OPEN', () => {
    expect(
      cardSaleStatus({ ...base, salesOpenUntil: null, nextSalesOpenAt: iso(now + D) }, now),
    ).toBe('NOT_OPEN');
  });
  it('có suất đang diễn, không suất nào đang bán → LIVE', () => {
    expect(
      cardSaleStatus(
        { ...base, nextSessionAt: null, salesOpenUntil: null, liveUntil: iso(now + H) },
        now,
      ),
    ).toBe('LIVE');
  });
  it('còn suất chưa diễn nhưng đã đóng bán → SALES_CLOSED', () => {
    expect(
      cardSaleStatus({ ...base, nextSessionAt: iso(now + 20 * 60_000), salesOpenUntil: null }, now),
    ).toBe('SALES_CLOSED');
  });
  it('mốc trong thẻ đã cũ (thẻ cache 2 phút, vừa qua mốc đóng) → không còn tính là đang bán', () => {
    expect(
      cardSaleStatus(
        { ...base, nextSessionAt: iso(now + 20 * 60_000), salesOpenUntil: iso(now - 1) },
        now,
      ),
    ).toBe('SALES_CLOSED');
  });
  it('hết suất → ENDED', () => {
    expect(cardSaleStatus({ ...base, nextSessionAt: null, salesOpenUntil: null }, now)).toBe(
      'ENDED',
    );
  });

  it('backend cũ, còn suất sắp tới: không đoán', () => {
    expect(cardSaleStatus({ nextSessionAt: iso(start), sessionCount: 1 })).toBeNull();
  });
  it('mọi suất đã qua: ENDED', () => {
    expect(cardSaleStatus({ nextSessionAt: null, sessionCount: 2 })).toBe('ENDED');
  });
});
