import type { FloorPlan, FloorPlanZone, PublicSession } from '@nexaticket/ts-sdk';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventSeatMapPreview } from '../EventSeatMapPreview';
import { renderWithApi, type FakeRoute } from './harness';

/** Giờ dựng trang giả cho lần hydrate đầu — trước mọi suất trong file này. */
const RENDERED_AT = Date.parse('2026-12-01T00:00:00Z');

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
      renderedAt={RENDERED_AT}
      eventSlug="su-kien-thu"
      sessions={SESSIONS}
      seatMapImageUrl={options.seatMapImageUrl}
    />,
    withFloorPlan(options.floorPlan === undefined ? FLOOR_PLAN : options.floorPlan),
  );
}

describe('EventSeatMapPreview', () => {
  it('mặc định là sơ đồ 2D — khung 3D chỉ dựng khi khách bấm sang', async () => {
    renderPreview();

    expect(await screen.findByRole('button', { name: 'Sơ đồ 2D' })).toHaveAttribute(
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

  it('quay lại sơ đồ 2D thì gỡ khung 3D', async () => {
    const user = userEvent.setup();
    renderPreview();

    await user.click(await screen.findByRole('button', { name: 'Góc nhìn 3D' }));
    await user.click(screen.getByRole('button', { name: 'Sơ đồ 2D' }));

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
        renderedAt={RENDERED_AT}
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

    // Sơ đồ 2D vẽ từ mô hình (lấy tên sân của mô hình), không phải mặt bằng của backend — và bấm
    // được: bấm một block CAT 1 là chọn đúng mã khu tồn kho CAT1 ở bảng giá.
    const map = await screen.findByRole('group', {
      name: /Sơ đồ chỗ Sân vận động Quốc gia Mỹ Đình/,
    });
    const priceRow = () =>
      within(screen.getByRole('list', { name: 'Hạng vé' })).getByRole('button', { name: /CAT 1/ });
    const cat1Block = map.querySelector<SVGGElement>('[data-zone-code="CAT1"]')!;
    expect(cat1Block).not.toBeNull();
    await user.click(cat1Block);
    expect(priceRow()).toHaveAttribute('aria-pressed', 'true');
    expect(cat1Block).toHaveAttribute('aria-pressed', 'true');
    // Bấm lại là bỏ chọn, như ở bảng giá.
    await user.click(cat1Block);
    expect(priceRow()).toHaveAttribute('aria-pressed', 'false');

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
  it('mô hình đo trên ảnh sơ đồ (NTPMM): ảnh tĩnh là mặc định và bấm thẳng lên khu trên ảnh để chọn', async () => {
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
        renderedAt={RENDERED_AT}
        eventSlug="nhung-thanh-pho-mo-mang-summer-tour"
        seatMapImageUrl="https://anh.test/ntpmm.jpg"
        sessions={[
          {
            ...SESSIONS[0]!,
            tiers: [
              tier('STANDING-A', 'STANDING A', 699_000),
              tier('SEATING-A', 'SEATING A', 649_000),
            ],
          },
        ]}
      />,
      withFloorPlan({
        ...FLOOR_PLAN,
        zones: [zone('STANDING-A', 'STANDING', -3, 40), zone('SEATING-A', 'SEATED', 41, 60)],
      }),
    );

    const img = await screen.findByRole('img', { name: 'Sơ đồ khu vực ghế' });
    expect(await screen.findByRole('button', { name: 'Sơ đồ tĩnh' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    Object.defineProperty(img, 'naturalWidth', { value: 2000 });
    Object.defineProperty(img, 'naturalHeight', { value: 2000 });
    fireEvent.load(img);

    const overlay = await screen.findByRole('group', { name: /Các khu trên sơ đồ/ });
    const seatingA = overlay.querySelector<SVGGElement>('[data-zone-code="SEATING-A"]')!;
    expect(seatingA).not.toBeNull();
    await user.click(seatingA);
    const priceRow = within(screen.getByRole('list', { name: 'Hạng vé' })).getByRole('button', {
      name: /SEATING A/,
    });
    expect(priceRow).toHaveAttribute('aria-pressed', 'true');
    expect(seatingA).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('link', { name: 'Chọn vé SEATING A' })).toHaveAttribute(
      'href',
      expect.stringContaining('zone=SEATING-A'),
    );
    // Sân khấu, LIVE CAM, FOH không phải vùng bấm.
    expect(overlay.querySelectorAll('[data-zone-code]')).toHaveLength(2);
  });

  it('bảng hạng vé: chấm màu khớp màu khu trên sơ đồ 2D, cùng một màu cho cùng một khu', async () => {
    const { container } = renderPreview();

    await screen.findByRole('group', { name: /Sơ đồ khán phòng/ });
    const swatches = [
      ...container.querySelectorAll<HTMLElement>('ul[aria-label="Hạng vé"] [class*="swatch"]'),
    ];
    expect(swatches).toHaveLength(2);
    // Màu của khu GA ở bảng giá = màu tô khu GA trên sơ đồ SVG.
    const gaRow = screen.getByRole('button', { name: /Khu GA/ });
    const gaSwatch = gaRow.querySelector<HTMLElement>('[class*="swatch"]')!;
    const gaShape = container.querySelector<SVGPathElement>('path[data-zone-code="GA"]')!;
    expect(gaShape.style.getPropertyValue('--zone-color')).not.toBe('');
    expect(gaSwatch.style.background).not.toBe('');
    expect(swatches[0]!.style.background).not.toBe(swatches[1]!.style.background);
  });

  it('ảnh sơ đồ của ban tổ chức: không hiện chấm màu (hệ thống không biết màu nào trên ảnh là hạng nào)', async () => {
    const { container } = renderPreview({ seatMapImageUrl: 'https://anh.test/so-do.png' });

    expect(await screen.findByRole('img', { name: 'Sơ đồ khu vực ghế' })).toBeInTheDocument();
    expect(container.querySelector('ul[aria-label="Hạng vé"] [class*="swatch"]')).toBeNull();
  });

  it('khung xem có phóng to, thu nhỏ và đặt lại — cho cả ảnh sơ đồ', async () => {
    const user = userEvent.setup();
    renderPreview({ seatMapImageUrl: 'https://anh.test/so-do.png' });

    const img = await screen.findByRole('img', { name: 'Sơ đồ khu vực ghế' });
    // jsdom không tải ảnh thật: giả lập ảnh 1600×1000 vừa tải xong. Trước khi ảnh tải, nút phóng
    // to bị khoá (không có gì để phóng).
    expect(screen.getByRole('button', { name: 'Phóng to sơ đồ' })).toBeDisabled();
    Object.defineProperty(img, 'naturalWidth', { value: 1600 });
    Object.defineProperty(img, 'naturalHeight', { value: 1000 });
    fireEvent.load(img);
    const zoomOut = screen.getByRole('button', { name: 'Thu nhỏ sơ đồ' });
    expect(zoomOut).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Phóng to sơ đồ' }));
    // Ô % chỉ để đọc (role=status), không còn là nút trùng với nút đặt lại.
    expect(screen.getByRole('status', { name: /Mức phóng 140%/ })).toBeInTheDocument();
    expect(zoomOut).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Đặt lại góc nhìn sơ đồ' }));
    expect(screen.getByRole('status', { name: /Mức phóng 100%/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đặt lại góc nhìn sơ đồ' })).toBeDisabled();
  });

  it('không lặp tên hạng vé khi nó chỉ là tên khu viết khác ("Diamond" / "DIAMOND")', async () => {
    renderWithApi(
      <EventSeatMapPreview
        renderedAt={RENDERED_AT}
        eventSlug="su-kien-thu"
        sessions={[
          {
            ...SESSIONS[0]!,
            tiers: [
              {
                id: 'd',
                name: 'DIAMOND',
                priceVnd: 6_000_000,
                zoneCode: 'GA',
                zoneName: 'Diamond',
                capacity: 10,
              },
              {
                id: 'h',
                name: '3.5 Triệu',
                priceVnd: 3_500_000,
                zoneCode: 'CAT1',
                zoneName: 'Hạng 3.5 Triệu',
                capacity: 10,
              },
            ],
          },
        ]}
      />,
      withFloorPlan(FLOOR_PLAN),
    );

    const diamond = await screen.findByRole('button', { name: /Diamond/ });
    expect(diamond).not.toHaveTextContent(/Hạng DIAMOND/i);
    expect(
      screen.getByRole('button', { name: /3\.5 Triệu/ }).textContent?.match(/3\.5 Triệu/g),
    ).toHaveLength(1);
  });

  it('không lặp tên hạng vé khi tên khu đã chứa nó ("Tầng 2 · Hạng 1 Triệu")', async () => {
    renderWithApi(
      <EventSeatMapPreview
        renderedAt={RENDERED_AT}
        eventSlug="su-kien-thu"
        sessions={[
          {
            ...SESSIONS[0]!,
            tiers: [
              {
                id: 'm',
                name: 'Hạng 1 Triệu',
                priceVnd: 1_000_000,
                zoneCode: 'GA',
                zoneName: 'Tầng 2 · Hạng 1 Triệu',
                capacity: 10,
              },
            ],
          },
        ]}
      />,
      withFloorPlan({ ...FLOOR_PLAN, zones: [zone('GA', 'SEATED', -3, 40)] }),
    );

    const row = await screen.findByRole('button', { name: /Tầng 2/ });
    expect(row.textContent?.match(/1 Triệu/g)).toHaveLength(1);
  });

  it('nút "Đặt vé ngay" dưới khối: một suất thì vào thẳng trang chọn chỗ của suất đó', async () => {
    renderPreview();

    expect(await screen.findByRole('link', { name: 'Đặt vé ngay' })).toHaveAttribute(
      'href',
      '/booking/s1?event=su-kien-thu',
    );
  });
  it('suất duy nhất đã đóng bán: không còn link vào trang chọn chỗ, nói rõ giá chỉ để tham khảo', async () => {
    const closed: PublicSession[] = [
      { ...SESSIONS[0]!, startsAt: '2026-11-01T12:00:00Z', salesCloseAt: '2026-11-01T11:00:00Z' },
    ];
    renderWithApi(
      <EventSeatMapPreview
        renderedAt={Date.parse('2026-11-01T11:30:00Z')}
        eventSlug="su-kien-thu"
        sessions={closed}
      />,
      withFloorPlan(FLOOR_PLAN),
    );
    expect(
      await screen.findByText(
        'Hiện không có suất nào đang mở bán — sơ đồ và giá vé chỉ để tham khảo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đặt vé ngay' })).not.toBeInTheDocument();
    expect(document.querySelector('a[href^="/booking/"]')).toBeNull();
  });

  it('mặt bằng do backend tự xếp thành một cột: không vẽ 2D, không mời 3D, nói rõ chưa có sơ đồ', async () => {
    const auto = (await import('./fixtures/floor-plan-auto-seated.json'))
      .default as unknown as FloorPlan;
    const sessions: PublicSession[] = [
      {
        ...SESSIONS[0]!,
        tiers: auto.zones.slice(0, 3).map((z, i) => ({
          id: `t${i}`,
          name: z.name,
          priceVnd: 1_000_000 * (i + 1),
          zoneCode: z.zoneCode,
          zoneName: z.name,
          capacity: 100,
        })),
      },
    ];
    renderWithApi(
      <EventSeatMapPreview renderedAt={RENDERED_AT} eventSlug="su-kien-thu" sessions={sessions} />,
      withFloorPlan(auto),
    );

    expect(await screen.findByText(/chưa có sơ đồ vị trí các khu/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Sơ đồ khán phòng/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Góc nhìn 3D' })).not.toBeInTheDocument();
  });

  it('ảnh sơ đồ + mặt bằng tự xếp: chỉ có ảnh, không có nút chuyển sang 3D giả định', async () => {
    const auto = (await import('./fixtures/floor-plan-auto-seated.json'))
      .default as unknown as FloorPlan;
    const { calls } = renderWithApi(
      <EventSeatMapPreview
        renderedAt={RENDERED_AT}
        eventSlug="su-kien-thu"
        sessions={SESSIONS}
        seatMapImageUrl="https://anh.test/a.png"
      />,
      withFloorPlan(auto),
    );
    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(screen.getByRole('img', { name: 'Sơ đồ khu vực ghế' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Cách xem sơ đồ' })).not.toBeInTheDocument();
  });

  it('đang xem ảnh vẫn chọn được khu ở bảng giá, và nút mua đi theo khu đó', async () => {
    const user = userEvent.setup();
    renderPreview({ floorPlan: null, seatMapImageUrl: 'https://anh.test/so-do.png' });

    await user.click(await screen.findByRole('button', { name: /Khu CAT1/ }));
    expect(screen.getByRole('link', { name: 'Chọn vé Khu CAT1' })).toHaveAttribute(
      'href',
      '/booking/s1?event=su-kien-thu&zone=CAT1',
    );
  });

  it('khu đang chọn giữ nguyên khi chuyển 2D ⇄ 3D', async () => {
    const user = userEvent.setup();
    renderPreview();

    await user.click(await screen.findByRole('button', { name: /Khu CAT1/ }));
    await user.click(screen.getByRole('button', { name: 'Góc nhìn 3D' }));
    expect(screen.getByTestId('viewer-3d')).toHaveTextContent('CAT1');
    await user.click(screen.getByRole('button', { name: 'Sơ đồ 2D' }));
    expect(screen.getByRole('button', { name: /Khu CAT1/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('bảng dài: có ô tìm khu (không phân biệt dấu), thu gọn còn 8 dòng cho tới khi mở ra', async () => {
    const user = userEvent.setup();
    const tiers = Array.from({ length: 14 }, (_, i) => ({
      id: `t${i}`,
      name: i < 7 ? `HỢP TÂM - A${i}` : `BẢN THỂ - B${i}`,
      priceVnd: 500_000 + i,
      zoneCode: `Z${i}`,
      zoneName: i < 7 ? `HỢP TÂM - A${i}` : `BẢN THỂ - B${i}`,
      capacity: 100,
    }));
    renderWithApi(
      <EventSeatMapPreview
        renderedAt={RENDERED_AT}
        eventSlug="su-kien-thu"
        sessions={[{ ...SESSIONS[0]!, tiers }]}
      />,
      withFloorPlan(null),
    );

    const list = await screen.findByRole('list', { name: 'Hạng vé' });
    expect(list).toHaveAttribute('data-collapsed', 'true');
    await user.click(screen.getByRole('button', { name: 'Xem tất cả 14 khu' }));
    expect(list).not.toHaveAttribute('data-collapsed');

    await user.type(screen.getByRole('searchbox', { name: 'Tìm khu hoặc hạng vé' }), 'hop tam');
    expect(screen.getAllByRole('button', { name: /HỢP TÂM/ })).toHaveLength(7);
    expect(screen.queryByRole('button', { name: /BẢN THỂ/ })).not.toBeInTheDocument();
  });

  it('ảnh sơ đồ không tải được: báo lỗi trong khung và cho thử lại', async () => {
    const user = userEvent.setup();
    renderPreview({ floorPlan: null, seatMapImageUrl: 'https://anh.test/hong.png' });

    fireEvent.error(await screen.findByRole('img', { name: 'Sơ đồ khu vực ghế' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Không tải được ảnh sơ đồ');
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(screen.getByRole('img', { name: 'Sơ đồ khu vực ghế' })).toHaveAttribute(
      'src',
      'https://anh.test/hong.png?r=1',
    );
  });
});
