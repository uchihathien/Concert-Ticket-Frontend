import type { FloorPlan, FloorPlanZone, PublicSession } from '@nexaticket/ts-sdk';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventSeatMapPreview } from '../EventSeatMapPreview';
import { renderWithApi, type FakeRoute } from './harness';

// Khung 3D thật cần WebGL, mà jsdom không có. Thứ được kiểm ở đây là khối sơ đồ ĐIỀU KHIỂN nó thế
// nào — mở lúc nào, đang ngồi khu nào — nên một bản thế in ra đúng hai điều đó là đủ.
vi.mock('../venue-3d/Venue3DViewer', () => ({
  Venue3DViewer: ({ selectedZone }: { selectedZone: string | null }) => (
    <div data-testid="viewer-3d">{selectedZone ?? 'toan-canh'}</div>
  ),
}));

function zone(
  zoneCode: string,
  kind: FloorPlanZone['kind'],
  y0: number,
  y1: number,
): FloorPlanZone {
  return {
    zoneCode,
    name: `Khu ${zoneCode}`,
    kind,
    seatCount: 100,
    layoutShape: 'GRID',
    layout: {
      shape: 'GRID',
      originX: 0,
      originY: 0,
      rotationDeg: null,
      innerRadius: null,
      startAngleDeg: null,
      endAngleDeg: null,
    },
    outline: [
      { x: -15, y: y0 },
      { x: 15, y: y0 },
      { x: 15, y: y1 },
      { x: -15, y: y1 },
    ],
    seats: [],
  };
}

/** Khu đứng GA và khán đài CAT1 đang bán; khu KHOA có trên mặt bằng nhưng không bán. */
const FLOOR_PLAN: FloorPlan = {
  venueId: 'v1',
  venueName: 'Sân thử',
  stage: { shape: 'RECTANGLE', x: 0, y: -7, width: 24, height: 4 },
  zones: [
    zone('GA', 'STANDING', -3, 40),
    zone('CAT1', 'SEATED', 41, 60),
    zone('KHOA', 'SEATED', 61, 70),
  ],
  bounds: { minX: -15, minY: -9, maxX: 15, maxY: 70 },
};

const SESSIONS: PublicSession[] = [
  {
    id: 's1',
    startsAt: '2027-01-10T13:00:00Z',
    endsAt: null,
    salesOpenAt: null,
    salesCloseAt: null,
    tiers: [
      {
        id: 't1',
        name: 'Vé đứng',
        priceVnd: 500_000,
        zoneCode: 'GA',
        zoneName: 'Khu GA',
        capacity: 100,
      },
      {
        id: 't2',
        name: 'Vé ngồi',
        priceVnd: 900_000,
        zoneCode: 'CAT1',
        zoneName: 'Khu CAT1',
        capacity: 100,
      },
    ],
  },
];

const withFloorPlan =
  (floorPlan: FloorPlan | null): FakeRoute =>
  () =>
    floorPlan ? { status: 200, body: floorPlan } : { status: 404, body: { message: 'Không có' } };

function renderPreview(options: { floorPlan?: FloorPlan | null; seatMapImageUrl?: string } = {}) {
  return renderWithApi(
    <EventSeatMapPreview
      eventSlug="su-kien-thu"
      sessions={SESSIONS}
      seatMapImageUrl={options.seatMapImageUrl}
    />,
    withFloorPlan(options.floorPlan === undefined ? FLOOR_PLAN : options.floorPlan),
  );
}

describe('EventSeatMapPreview', () => {
  it('mặc định là sơ đồ tĩnh — khung 3D chỉ dựng khi khách bấm sang', async () => {
    renderPreview();

    expect(await screen.findByRole('button', { name: 'Sơ đồ tĩnh' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByTestId('viewer-3d')).not.toBeInTheDocument();
  });

  it('sơ đồ tĩnh: bấm một khu ở bảng giá là chọn khu đó và hiện nút vào thẳng trang chọn chỗ', async () => {
    const user = userEvent.setup();
    renderPreview();

    const row = await screen.findByRole('button', { name: /Khu GA/ });
    await user.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: /Chọn vé/ })).toHaveAttribute(
      'href',
      '/booking/s1?event=su-kien-thu&zone=GA',
    );

    // Bấm lại là bỏ chọn.
    await user.click(row);
    expect(row).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('link', { name: /Chọn vé/ })).not.toBeInTheDocument();
  });

  it('toàn vé đứng thì không vẽ sơ đồ tự dựng, chỉ còn bảng giá và vẫn chọn được hạng vé', async () => {
    const user = userEvent.setup();
    renderPreview({
      floorPlan: {
        ...FLOOR_PLAN,
        zones: [zone('GA', 'STANDING', -3, 20), zone('CAT1', 'STANDING', 21, 40)],
      },
    });

    const row = await screen.findByRole('button', { name: /Khu GA/ });
    expect(screen.queryByRole('group', { name: /Sơ đồ khán phòng/ })).not.toBeInTheDocument();
    await user.click(row);
    expect(screen.getByRole('link', { name: /Chọn vé/ })).toHaveAttribute(
      'href',
      '/booking/s1?event=su-kien-thu&zone=GA',
    );
  });

  it('bấm "Góc nhìn 3D" mở mô hình ở toàn cảnh; bấm một khu trong bảng giá là ngồi vào khu đó', async () => {
    const user = userEvent.setup();
    renderPreview();

    await user.click(await screen.findByRole('button', { name: 'Góc nhìn 3D' }));
    expect(screen.getByTestId('viewer-3d')).toHaveTextContent('toan-canh');

    const row = screen.getByRole('button', { name: /Khu CAT1/ });
    await user.click(row);
    expect(screen.getByTestId('viewer-3d')).toHaveTextContent('CAT1');
    expect(row).toHaveAttribute('aria-pressed', 'true');

    // Bấm lại chính khu đó là đứng dậy về toàn cảnh.
    await user.click(row);
    expect(screen.getByTestId('viewer-3d')).toHaveTextContent('toan-canh');
  });

  it('quay lại sơ đồ tĩnh thì gỡ khung 3D', async () => {
    const user = userEvent.setup();
    renderPreview();

    await user.click(await screen.findByRole('button', { name: 'Góc nhìn 3D' }));
    await user.click(screen.getByRole('button', { name: 'Sơ đồ tĩnh' }));

    expect(screen.queryByTestId('viewer-3d')).not.toBeInTheDocument();
  });

  it('có ảnh sơ đồ của ban tổ chức: ảnh là bản tĩnh, và vẫn chuyển sang 3D được', async () => {
    const user = userEvent.setup();
    renderPreview({ seatMapImageUrl: 'https://anh.test/so-do.png' });

    // Ảnh hiện ngay, không chờ mặt bằng.
    expect(screen.getByRole('img', { name: 'Sơ đồ khu vực ghế' })).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Góc nhìn 3D' }));
    expect(screen.getByTestId('viewer-3d')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Sơ đồ khu vực ghế' })).not.toBeInTheDocument();
  });

  it('không có mặt bằng thì không mời xem 3D — chỉ còn ảnh tĩnh', async () => {
    const { calls } = renderPreview({
      floorPlan: null,
      seatMapImageUrl: 'https://anh.test/so-do.png',
    });

    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(screen.getByRole('img', { name: 'Sơ đồ khu vực ghế' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Góc nhìn 3D' })).not.toBeInTheDocument();
  });

  it('sự kiện có mô hình dựng tay: sơ đồ tĩnh vẽ từ mô hình, và hạng vé nối sang một block của nó', async () => {
    const user = userEvent.setup();
    const tier = (zoneCode: string, zoneName: string, priceVnd: number) => ({
      id: `t-${zoneCode}`,
      name: zoneName,
      priceVnd,
      zoneCode,
      zoneName,
      capacity: 100,
    });
    renderWithApi(
      <EventSeatMapPreview
        // Trùng `id` của mô hình sân Mỹ Đình trong `venue-3d/events/`.
        eventSlug="bigbang-my-dinh"
        sessions={[
          {
            ...SESSIONS[0]!,
            tiers: [tier('CAT1', 'CAT 1', 6_500_000), tier('STANDING', 'Standing Zone', 4_500_000)],
          },
        ]}
      />,
      withFloorPlan({
        ...FLOOR_PLAN,
        zones: [zone('STANDING', 'STANDING', -3, 40), zone('CAT1', 'SEATED', 41, 60)],
      }),
    );

    // Sơ đồ tĩnh là hình vẽ từ mô hình (lấy tên sân của mô hình), không phải mặt bằng của backend.
    expect(
      await screen.findByRole('img', { name: /Sơ đồ chỗ Sân vận động Quốc gia Mỹ Đình/ }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Góc nhìn 3D' }));
    const row = screen.getByRole('button', { name: /CAT 1/ });
    await user.click(row);

    // Khung 3D nhận mã BLOCK của mô hình chứ không phải mã khu tồn kho, còn dòng giá vẫn sáng
    // theo mã khu tồn kho — lớp nối ở giữa lo phần dịch.
    const shown = screen.getByTestId('viewer-3d').textContent;
    expect(shown).not.toBe('toan-canh');
    expect(shown).not.toBe('CAT1');
    expect(row).toHaveAttribute('aria-pressed', 'true');
  });
});
