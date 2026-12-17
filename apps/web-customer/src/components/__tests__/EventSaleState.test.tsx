import type { PublicSession } from '@nexaticket/ts-sdk';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EventBuyArea, SessionCard } from '../EventSaleState';

const H = 60 * 60_000;
const D = 24 * H;
const iso = (ms: number) => new Date(ms).toISOString();

function session(
  id: string,
  startsAt: number,
  overrides: Partial<PublicSession> = {},
): PublicSession {
  return {
    id,
    startsAt: iso(startsAt),
    endsAt: iso(startsAt + 3 * H),
    salesOpenAt: iso(startsAt - 30 * D),
    salesCloseAt: iso(startsAt - 30 * 60_000),
    tiers: [
      {
        id: `${id}-t`,
        name: 'Ghế thường',
        priceVnd: 500_000,
        zoneCode: 'A',
        zoneName: 'Khu A',
        capacity: 100,
      },
    ],
    ...overrides,
  };
}

function renderCard(s: PublicSession, now: number) {
  return render(
    <ul>
      <SessionCard session={s} eventSlug="dem-nhac" defaultOpen={false} renderedAt={now} />
    </ul>,
  );
}

describe('SessionCard — trạng thái theo từng suất', () => {
  const now = Date.now();

  it('đang mở bán: nhãn "Đang mở bán" và nút Chọn chỗ dẫn vào trang đặt vé', () => {
    renderCard(session('s1', now + 10 * D), now);
    expect(screen.getByText('Đang mở bán')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chọn chỗ' })).toHaveAttribute(
      'href',
      '/booking/s1?event=dem-nhac',
    );
  });

  it('còn dưới 24 giờ tới mốc đóng: "Sắp đóng bán", vẫn mua được', () => {
    renderCard(session('s1', now + 5 * H), now);
    expect(screen.getByText('Sắp đóng bán')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chọn chỗ' })).toBeInTheDocument();
  });

  it('đã tới mốc đóng bán nhưng chưa diễn: "Đã đóng bán", không có nút, có câu giải thích, vẫn xem giá', () => {
    renderCard(session('s1', now + 10 * 60_000), now);
    expect(screen.getByText('Đã đóng bán')).toBeInTheDocument();
    expect(screen.getByText('Suất diễn này đã đóng bán vé.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Chọn chỗ' })).not.toBeInTheDocument();
    expect(screen.getByText(/Giá tham khảo từ/)).toBeInTheDocument();
  });

  it('đang diễn ra: không nhận đặt vé mới', () => {
    renderCard(session('s1', now - H), now);
    expect(screen.getByText('Đang diễn ra')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Chọn chỗ' })).not.toBeInTheDocument();
  });

  it('đã kết thúc', () => {
    renderCard(session('s1', now - 5 * H), now);
    expect(screen.getByText('Đã kết thúc')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Chọn chỗ' })).not.toBeInTheDocument();
  });

  it('chưa mở bán: nút bị khoá và nói mốc mở bán', () => {
    renderCard(session('s1', now + 40 * D), now);
    expect(screen.getByText('Sắp mở bán')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chọn chỗ' })).toBeDisabled();
    expect(screen.getByText(/^Mở bán từ /)).toBeInTheDocument();
  });

  it('mốc đóng bán khai sau giờ diễn: suất đang diễn vẫn không cho mua', () => {
    renderCard(session('s1', now - 10 * 60_000, { salesCloseAt: iso(now + 2 * H) }), now);
    expect(screen.getByText('Đang diễn ra')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Chọn chỗ' })).not.toBeInTheDocument();
  });
});

describe('EventBuyArea — nút "Mua vé ngay" của băng rôn', () => {
  const now = Date.now();

  it('nhiều suất, suất đầu đã đóng, suất sau còn bán: vẫn có nút, giá từ suất còn bán', () => {
    const closed = session('s1', now + 10 * 60_000, {
      tiers: [
        { id: 't1', name: 'Rẻ', priceVnd: 100_000, zoneCode: 'A', zoneName: 'A', capacity: 1 },
      ],
    });
    const open = session('s2', now + 7 * D);
    render(<EventBuyArea sessions={[closed, open]} renderedAt={now} anchor="ve" variant="hero" />);
    expect(screen.getByRole('link', { name: 'Mua vé ngay' })).toBeInTheDocument();
    expect(screen.getByText(/500\.000/)).toBeInTheDocument();
    expect(screen.queryByText(/100\.000/)).not.toBeInTheDocument();
  });

  it('mọi suất đã kết thúc: không có nút, nói "Đã kết thúc"', () => {
    render(
      <EventBuyArea
        sessions={[session('s1', now - 2 * D)]}
        renderedAt={now}
        anchor="ve"
        variant="hero"
      />,
    );
    expect(screen.queryByRole('link', { name: 'Mua vé ngay' })).not.toBeInTheDocument();
    expect(screen.getByText('Đã kết thúc')).toBeInTheDocument();
  });

  it('đã đóng bán nhưng chưa diễn: nói "Đã đóng bán", không nói "Đã kết thúc"', () => {
    render(
      <EventBuyArea
        sessions={[session('s1', now + 10 * 60_000)]}
        renderedAt={now}
        anchor="ve"
        variant="sticky"
      />,
    );
    expect(screen.getByText('Đã đóng bán')).toBeInTheDocument();
    expect(screen.queryByText('Đã kết thúc')).not.toBeInTheDocument();
  });
});
