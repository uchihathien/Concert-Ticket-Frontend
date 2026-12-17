import type { SeatMap } from '@nexaticket/ts-sdk';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SeatPicker } from '../SeatPicker';
import { renderWithApi, type FakeCall, type FakeRoute } from './harness';

/** Suất đang mở bán: đóng bán sau một năm kể từ lúc chạy test. */
const OPEN_WINDOW = {
  startsAt: new Date(Date.now() + 366 * 86_400_000).toISOString(),
  salesOpenAt: new Date(Date.now() - 86_400_000).toISOString(),
  salesCloseAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
  tierCount: 1,
};

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => replace.mockReset());

function seat(
  code: string,
  zone: string,
  status: SeatMap['seats'][number]['status'],
  price: number,
) {
  return {
    id: `id-${code}`,
    seatCode: code,
    zoneCode: zone,
    sectionLabel: `Khu ${zone}`,
    rowLabel: '1',
    seatLabel: code,
    posX: null,
    posY: null,
    ticketTypeId: `tt-${zone}`,
    ticketTypeName: `Hạng ${zone}`,
    priceVnd: price,
    status,
  };
}

/** Khu A: 2 ghế trống / 3 ghế. Khu B: 1 ghế trống. Khu đứng SAN: 5 chỗ. Còn mua được 3 vé. */
const SEAT_MAP: SeatMap = {
  eventSessionId: 's1',
  availabilityVersion: 1,
  seats: [
    seat('A-1', 'A', 'AVAILABLE', 1_500_000),
    seat('A-2', 'A', 'AVAILABLE', 1_500_000),
    seat('A-3', 'A', 'SOLD', 1_500_000),
    seat('B-1', 'B', 'AVAILABLE', 800_000),
    seat('B-2', 'B', 'HELD', 800_000),
  ],
  standingZones: [
    {
      zoneCode: 'SAN',
      ticketTypeId: 'tt-san',
      ticketTypeName: 'Vé đứng',
      priceVnd: 300_000,
      available: 5,
      capacity: 100,
    },
  ],
  purchaseAllowance: { limit: 4, used: 1, remaining: 3 },
};

function routes(overrides: Partial<Record<string, FakeRoute>> = {}): FakeRoute {
  return (call: FakeCall) => {
    const key = `${call.method} ${call.path}`;
    const override = overrides[key];
    if (override) return override(call);
    if (key === 'GET /v1/sessions/s1/seats') return { status: 200, body: SEAT_MAP };
    // Những lần làm mới sau chỉ hỏi phần thay đổi; mặc định là không có gì đổi.
    if (key.startsWith('GET /v1/sessions/s1/seats/changes?since=')) {
      return {
        status: 200,
        body: {
          eventSessionId: 's1',
          availabilityVersion: SEAT_MAP.availabilityVersion,
          resync: false,
          seats: [],
          standingZones: null,
          purchaseAllowance: SEAT_MAP.purchaseAllowance,
        },
      };
    }
    // Mặt bằng hỏng không được chặn việc mua vé.
    if (key === 'GET /v1/events/show/floor-plan')
      return { status: 404, body: { code: 'NOT_FOUND' } };
    if (key === 'POST /v1/sessions/s1/holds') {
      return {
        status: 201,
        body: {
          holdId: 'h1',
          expiresAt: '2026-11-01T12:10:00Z',
          seatIds: [],
          availabilityVersion: 2,
        },
      };
    }
    if (key === 'POST /v1/orders') {
      return {
        status: 201,
        body: {
          orderId: 'o1',
          orderNumber: 'NT1',
          totalVnd: 0,
          paymentReference: 'NT1',
          vietQrPayload: 'x',
          checkoutUrl: null,
          paymentExpiresAt: '2026-11-01T12:15:00Z',
        },
      };
    }
    throw new Error(`Không có route giả cho ${key}`);
  };
}

function mount(route = routes()) {
  return renderWithApi(
    <SeatPicker
      eventSessionId="s1"
      eventSlug="show"
      eventTitle="Đêm nhạc Hạ"
      saleWindow={OPEN_WINDOW}
      renderedAt={Date.now()}
    />,
    route,
  );
}

/** Khu lưới A, B trên mặt bằng — cùng dạng toạ độ `FloorPlan.of` ở catalog-service trả về. */
function gridZone(zoneCode: string, originY: number) {
  return {
    zoneCode,
    name: `Khu ${zoneCode}`,
    kind: 'SEATED' as const,
    seatCount: 10,
    layoutShape: 'GRID' as const,
    layout: {
      shape: 'GRID' as const,
      originX: 0,
      originY,
      rotationDeg: 0,
      innerRadius: null,
      startAngleDeg: null,
      endAngleDeg: null,
    },
    outline: [
      { x: -5, y: originY - 0.7 },
      { x: 5, y: originY - 0.7 },
      { x: 5, y: originY + 0.7 },
      { x: -5, y: originY + 0.7 },
    ],
    seats: [],
  };
}

function floorPlan(originA: number, originB: number) {
  return {
    venueId: 'v1',
    venueName: 'Nhà hát',
    stage: { shape: 'RECTANGLE', x: 0, y: -7, width: 24, height: 4 },
    zones: [gridZone('A', originA), gridZone('B', originB)],
    bounds: { minX: -13, minY: -9, maxX: 13, maxY: 12 },
  };
}

const zone = (name: string) => screen.getByRole('heading', { name, level: 3 }).closest('section')!;
const plus = (name: string) => screen.getByRole('button', { name: `Thêm một vé ${name}` });
const submitButton = () => screen.getByRole('button', { name: /Giữ chỗ và thanh toán/ });

describe('SeatPicker', () => {
  it('liệt kê khu đắt trước, đếm chỉ ghế AVAILABLE, khu đứng ghi rõ không đánh số', async () => {
    mount();
    await screen.findByRole('heading', { name: 'Khu A', level: 3 });

    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(['Khu A', 'Khu B', 'Vé đứng']);
    expect(within(zone('Khu A')).getByText(/Còn 2 ghế/)).toBeInTheDocument();
    expect(within(zone('Khu B')).getByText(/Còn 1 ghế/)).toBeInTheDocument();
    expect(
      within(zone('Vé đứng')).getByText(/Còn 5 chỗ · khu đứng, không đánh số/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Bạn còn mua được 3 vé cho suất này \(đã mua 1\)/)).toBeInTheDocument();
  });

  it('số vé còn mua được trừ dần theo lựa chọn hiện tại', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('heading', { name: 'Vé đứng', level: 3 });

    await user.click(plus('Vé đứng'));
    await user.click(plus('Vé đứng'));
    expect(
      screen.getByText(/Sau lựa chọn này, bạn còn mua thêm được 1 vé cho suất này \(đã mua 1\)/),
    ).toBeInTheDocument();
  });

  it('nút "+" khoá khi đã chọn hết số chỗ còn trống của khu', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('heading', { name: 'Khu B', level: 3 });

    await user.click(plus('Khu B'));
    expect(plus('Khu B')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bớt một vé Khu B' })).toBeEnabled();
  });

  it('vượt trần mua thì báo lỗi và khoá nút đặt, kể cả khi đã đồng ý điều khoản', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('heading', { name: 'Vé đứng', level: 3 });

    await user.click(screen.getByRole('checkbox'));
    for (let i = 0; i < 4; i++) await user.click(plus('Vé đứng'));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Vượt quá số vé được mua cho suất này — bạn chỉ còn mua được 3 vé.',
    );
    expect(submitButton()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Bớt một vé Vé đứng' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(submitButton()).toBeEnabled();
  });

  it('chưa tick đồng ý điều khoản thì không đặt được — ô không tick sẵn', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('heading', { name: 'Khu A', level: 3 });
    await user.click(plus('Khu A'));

    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(submitButton()).toBeDisabled();
  });

  it('giữ chỗ theo khu rồi đặt đơn với HAI khoá chống trùng khác nhau, rồi sang trang thanh toán', async () => {
    const user = userEvent.setup();
    const { calls } = mount();
    await screen.findByRole('heading', { name: 'Khu A', level: 3 });

    await user.click(plus('Khu A'));
    await user.click(plus('Khu A'));
    await user.click(plus('Vé đứng'));
    expect(screen.getByText('3 vé đã chọn')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox'));
    await user.click(submitButton());

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/orders/o1/pay'));

    const hold = calls.find((c) => c.method === 'POST' && c.path === '/v1/sessions/s1/holds')!;
    const order = calls.find((c) => c.method === 'POST' && c.path === '/v1/orders')!;
    expect(hold.body).toEqual({
      seatIds: [],
      seatedZones: [{ zoneCode: 'A', quantity: 2 }],
      standing: [{ zoneCode: 'SAN', quantity: 1 }],
    });
    expect(order.body).toEqual({ holdId: 'h1' });
    expect(hold.headers['Idempotency-Key']).toBeTruthy();
    expect(order.headers['Idempotency-Key']).toBeTruthy();
    expect(order.headers['Idempotency-Key']).not.toBe(hold.headers['Idempotency-Key']);
  });

  it('giữ chỗ bị từ chối: câu tiếng Việt từ từ điển lỗi (không phải detail tiếng Anh), xoá lựa chọn, tải lại sơ đồ', async () => {
    const user = userEvent.setup();
    const { calls } = mount(
      routes({
        'POST /v1/sessions/s1/holds': () => ({
          status: 409,
          body: { code: 'SEAT_UNAVAILABLE', detail: 'Seat is no longer available' },
        }),
      }),
    );
    await screen.findByRole('heading', { name: 'Khu A', level: 3 });

    await user.click(plus('Khu A'));
    await user.click(screen.getByRole('checkbox'));
    await user.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent('Seat is no longer available');
    expect(alert.textContent?.trim().length).toBeGreaterThan(0);
    expect(screen.getByText('Chọn khu và số lượng vé để tiếp tục.')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    // Không đặt đơn khi giữ chỗ hỏng.
    expect(calls.some((c) => c.path === '/v1/orders')).toBe(false);
    await waitFor(() =>
      // Lần đầu tải bản đầy đủ, lần làm mới sau khi giữ hỏng chỉ hỏi phần thay đổi.
      expect(calls.some((c) => c.path.startsWith('/v1/sessions/s1/seats/changes?since='))).toBe(
        true,
      ),
    );
  });

  it('inventory báo SALES_CLOSED (đóng bán khi đang chọn): thay trang bằng lời giải thích và đường quay về, không đặt đơn', async () => {
    const user = userEvent.setup();
    const { calls } = mount(
      routes({
        'POST /v1/sessions/s1/holds': () => ({
          status: 409,
          body: { code: 'SALES_CLOSED', detail: 'Sales window is closed' },
        }),
      }),
    );
    await screen.findByRole('heading', { name: 'Khu A', level: 3 });

    await user.click(plus('Khu A'));
    await user.click(screen.getByRole('checkbox'));
    await user.click(submitButton());

    expect(await screen.findByText('Suất diễn này đã đóng bán vé.')).toBeInTheDocument();
    expect(screen.queryByText('Sales window is closed')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quay lại trang sự kiện' })).toHaveAttribute(
      'href',
      '/events/show',
    );
    // Không còn nút giữ chỗ để bấm lại một lượt chắc chắn bị từ chối.
    expect(screen.queryByRole('button', { name: /Giữ chỗ và thanh toán/ })).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(calls.some((c) => c.path === '/v1/orders')).toBe(false);
  });

  it('suất tới mốc đóng bán trong lúc khách đang chọn: tự khoá, không cần tải lại trang', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const closesAt = Date.now() + 60_000;
      renderWithApi(
        <SeatPicker
          eventSessionId="s1"
          eventSlug="show"
          eventTitle="Đêm nhạc Hạ"
          saleWindow={{
            startsAt: new Date(closesAt + 30 * 60_000).toISOString(),
            salesOpenAt: new Date(Date.now() - 86_400_000).toISOString(),
            salesCloseAt: new Date(closesAt).toISOString(),
            tierCount: 1,
          }}
          renderedAt={Date.now()}
        />,
        routes(),
      );
      await screen.findByRole('heading', { name: 'Khu A', level: 3 });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(61_000);
      });

      expect(await screen.findByText('Suất diễn này đã đóng bán vé.')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Khu A', level: 3 })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hết sạch chỗ thì báo "Suất này đã bán hết"', async () => {
    mount(
      routes({
        'GET /v1/sessions/s1/seats': () => ({
          status: 200,
          body: {
            ...SEAT_MAP,
            seats: SEAT_MAP.seats.map((s) => ({ ...s, status: 'SOLD' })),
            standingZones: SEAT_MAP.standingZones.map((z) => ({ ...z, available: 0 })),
          },
        }),
      }),
    );
    expect(await screen.findByText('Suất này đã bán hết.')).toBeInTheDocument();
  });

  it('khu hết chỗ trống: "Tạm hết vé" khi còn người đang giữ, "Hết vé" khi đã bán hết', async () => {
    mount(
      routes({
        'GET /v1/sessions/s1/seats': () => ({
          status: 200,
          body: {
            ...SEAT_MAP,
            seats: [
              seat('A-1', 'A', 'SOLD', 1_500_000),
              seat('B-1', 'B', 'HELD', 800_000),
              seat('B-2', 'B', 'SOLD', 800_000),
            ],
          },
        }),
      }),
    );
    await screen.findByRole('heading', { name: 'Khu A', level: 3 });
    expect(within(zone('Khu A')).getByText('Hết vé')).toBeInTheDocument();
    expect(within(zone('Khu B')).getByText('Tạm hết vé')).toBeInTheDocument();
    expect(within(zone('Khu B')).getByText(/không thanh toán trong 10 phút/)).toBeInTheDocument();
    expect(zone('Khu B')).toHaveAttribute('data-stock', 'held');
    expect(within(zone('Khu B')).getByRole('button', { name: /Thêm một vé/ })).toBeDisabled();
    // Khu còn vé vẫn mua được.
    expect(within(zone('Vé đứng')).getByRole('button', { name: /Thêm một vé/ })).toBeEnabled();
  });

  it('vào từ sơ đồ với khu chọn sẵn nhưng khu vừa bị giữ hết: bộ đếm về 0, không gửi giữ chỗ', async () => {
    renderWithApi(
      <SeatPicker
        eventSessionId="s1"
        eventSlug="show"
        eventTitle="Đêm nhạc Hạ"
        saleWindow={OPEN_WINDOW}
        renderedAt={Date.now()}
        initialZone="B"
      />,
      routes({
        'GET /v1/sessions/s1/seats': () => ({
          status: 200,
          body: {
            ...SEAT_MAP,
            seats: SEAT_MAP.seats.map((s) => (s.zoneCode === 'B' ? { ...s, status: 'HELD' } : s)),
          },
        }),
      }),
    );
    await screen.findByRole('heading', { name: 'Khu B', level: 3 });
    await waitFor(() =>
      expect(within(zone('Khu B')).getByText('0', { selector: 'span' })).toBeInTheDocument(),
    );
  });

  it('tên khu chứa HTML do ban tổ chức đặt hiện ra thành chữ', async () => {
    const evil = '<img src=x onerror="window.__xss=1">';
    const { container } = mount(
      routes({
        'GET /v1/sessions/s1/seats': () => ({
          status: 200,
          body: {
            ...SEAT_MAP,
            seats: [{ ...seat('X-1', 'X', 'AVAILABLE', 100), sectionLabel: evil }],
            standingZones: [],
          },
        }),
      }),
    );
    expect(await screen.findByRole('heading', { name: evil, level: 3 })).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  describe('góc nhìn 3D', () => {
    const withPlan = (plan: ReturnType<typeof floorPlan>) =>
      routes({ 'GET /v1/events/show/floor-plan': () => ({ status: 200, body: plan }) });

    it('mặt bằng do backend tự xếp thành một cột: không hiện nút 3D nào (trước đây hiện mà bấm không mở gì)', async () => {
      // Sân khấu đáy ở -5 → khu đầu ở -2,5, khu sau cách mép dưới khu trước 2,5 đơn vị.
      mount(withPlan(floorPlan(-2.5, 0)));
      await screen.findByRole('heading', { name: 'Khu A', level: 3 });

      expect(screen.queryByRole('button', { name: /Xem góc nhìn 3D/ })).toBeNull();
      expect(screen.queryByRole('region', { name: 'Góc nhìn 3D từ chỗ ngồi' })).toBeNull();
    });

    it('mặt bằng do người dựng đặt: nút ở từng khu đi kèm khung 3D để mở ra', async () => {
      mount(withPlan(floorPlan(0, 9)));
      await screen.findByRole('button', { name: 'Xem góc nhìn 3D từ Khu A' });

      expect(screen.getByRole('button', { name: 'Xem góc nhìn 3D từ Khu B' })).toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Góc nhìn 3D từ chỗ ngồi' })).toBeInTheDocument();
    });

    it('sự kiện có mô hình dựng tay: bấm một khu trên sơ đồ là thêm 1 vé ở khu đó', async () => {
      const user = userEvent.setup();
      // jsdom không cuộn; bấm khu trên sơ đồ sẽ cuộn tới dòng của khu đó.
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      const seats: SeatMap = {
        ...SEAT_MAP,
        seats: [seat('G-1', 'GHE', 'AVAILABLE', 500_000), seat('G-2', 'GHE', 'AVAILABLE', 500_000)],
        standingZones: [{ ...SEAT_MAP.standingZones[0]!, zoneCode: 'DUNG' }],
      };
      renderWithApi(
        // Trùng slug của một show demo có mô hình nhà hát mẫu (`venue-3d/events/demo-theaters.ts`).
        <SeatPicker
          eventSessionId="s1"
          eventSlug="demo-show-gan-het-ve"
          eventTitle="Xuân Sớm"
          saleWindow={OPEN_WINDOW}
          renderedAt={Date.now()}
        />,
        routes({
          'GET /v1/sessions/s1/seats': () => ({ status: 200, body: seats }),
          // Như prod: mặt bằng do backend tự xếp thành một cột — vẽ từ nó thì không bấm được gì.
          'GET /v1/events/demo-show-gan-het-ve/floor-plan': () => ({
            status: 200,
            body: floorPlan(-2.5, 0),
          }),
        }),
      );

      const map = await screen.findByRole('group', { name: /Sơ đồ chỗ Sân khấu Mây Trắng/ });
      const block = map.querySelector<SVGGElement>('[data-zone-code="GHE"]')!;
      expect(block).not.toBeNull();
      await user.click(block);

      expect(await screen.findByText(/Tạm tính|Tổng/)).toBeInTheDocument();
      expect(block).toHaveAttribute('aria-pressed', 'true');
      expect(scroll).toHaveBeenCalled();
    });
  });

  describe('mã khuyến mãi', () => {
    function withPromo(check: FakeRoute, calls: FakeCall[]): FakeRoute {
      const base = routes();
      return (call) => {
        calls.push(call);
        if (
          call.method === 'GET' &&
          call.path.startsWith('/v1/events/sessions/s1/promotion-check')
        ) {
          return check(call);
        }
        return base(call);
      };
    }

    it('áp mã: hiện số giảm, tổng thanh toán, và gửi mã chuẩn hoá khi đặt đơn', async () => {
      const user = userEvent.setup();
      const calls: FakeCall[] = [];
      mount(
        withPromo(() => ({ status: 200, body: { code: 'GIAM10', discountVnd: 150_000 } }), calls),
      );
      await screen.findByRole('heading', { name: 'Khu A', level: 3 });

      await user.click(plus('Khu A'));
      await user.type(screen.getByRole('textbox', { name: 'Mã khuyến mãi' }), 'giam10');
      await user.click(screen.getByRole('button', { name: 'Áp dụng' }));

      expect(await screen.findByText('GIAM10')).toBeInTheDocument();
      expect(screen.getByText(/Tổng thanh toán/)).toBeInTheDocument();
      const check = calls.find((c) => c.path.includes('promotion-check'))!;
      expect(check.path).toContain('code=GIAM10');
      expect(check.path).toContain('subtotalVnd=1500000');

      await user.click(screen.getByRole('checkbox'));
      await user.click(submitButton());
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/orders/o1/pay'));
      const order = calls.find((c) => c.method === 'POST' && c.path === '/v1/orders')!;
      expect(order.body).toMatchObject({ holdId: 'h1', promotionCode: 'GIAM10' });
    });

    it('mã bị từ chối: hiện đúng lý do backend gửi, không áp giảm', async () => {
      const user = userEvent.setup();
      const calls: FakeCall[] = [];
      mount(
        withPromo(
          () => ({
            status: 422,
            body: { code: 'PROMOTION_INVALID', status: 422, detail: 'Mã khuyến mãi đã hết hạn' },
          }),
          calls,
        ),
      );
      await screen.findByRole('heading', { name: 'Khu A', level: 3 });

      await user.click(plus('Khu A'));
      await user.type(screen.getByRole('textbox', { name: 'Mã khuyến mãi' }), 'CU');
      await user.click(screen.getByRole('button', { name: 'Áp dụng' }));

      expect(await screen.findByText('Mã khuyến mãi đã hết hạn')).toBeInTheDocument();
      expect(screen.queryByText(/Tổng thanh toán/)).toBeNull();
    });
  });
});
