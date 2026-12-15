// @vitest-environment node
//
// Môi trường node, không phải jsdom: jsdom không có fetch, nên fetch của undici sẽ nhận
// AbortSignal của jsdom và từ chối. Trình duyệt thật dùng chung một implementation nên không
// gặp chuyện này — đây là hạn chế của môi trường test, không phải của client.
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { applySeatMapChanges, fetchSeatMap, placeHold } from '../api/inventory';
import { createApiClient } from '../http/client';
import type { SeatMap, SeatMapChanges } from '../types/inventory';

const BASE_URL = 'http://gateway.test';
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const client = createApiClient({ baseUrl: BASE_URL });

const seatMap: SeatMap = {
  eventSessionId: 's1',
  availabilityVersion: 7,
  seats: [
    {
      id: 'seat-1',
      seatCode: 'A-12-07',
      zoneCode: 'A',
      sectionLabel: 'Khán đài A',
      rowLabel: '12',
      seatLabel: '07',
      posX: 10,
      posY: 20,
      ticketTypeId: 'tt-1',
      ticketTypeName: 'VIP',
      priceVnd: 1_200_000,
      status: 'AVAILABLE',
    },
  ],
  standingZones: [
    {
      zoneCode: 'FLOOR',
      ticketTypeId: 'tt-2',
      ticketTypeName: 'Vé đứng',
      priceVnd: 500_000,
      available: 340,
      capacity: 2000,
    },
  ],
  purchaseAllowance: { limit: 8, used: 2, remaining: 6 },
};

describe('fetchSeatMap', () => {
  it('lần đầu lấy đủ dữ liệu và giữ lại ETag', async () => {
    server.use(
      http.get(`${BASE_URL}/v1/sessions/s1/seats`, () =>
        HttpResponse.json(seatMap, { headers: { ETag: '"7-user-1"' } }),
      ),
    );

    const snapshot = await fetchSeatMap(client, 's1');
    expect(snapshot.etag).toBe('"7-user-1"');
    expect(snapshot.data.availabilityVersion).toBe(7);
  });

  it('đã có bản trước: chỉ hỏi phần thay đổi kể từ version đang có rồi gộp vào', async () => {
    let since: string | null = null;
    const changes: SeatMapChanges = {
      eventSessionId: 's1',
      availabilityVersion: 9,
      resync: false,
      seats: [{ ...seatMap.seats[0]!, status: 'HELD' }],
      standingZones: null,
      purchaseAllowance: { limit: 8, used: 3, remaining: 5 },
    };
    server.use(
      http.get(`${BASE_URL}/v1/sessions/s1/seats/changes`, ({ request }) => {
        since = new URL(request.url).searchParams.get('since');
        return HttpResponse.json(changes);
      }),
      // Không được tải lại bản đầy đủ: đó chính là thứ đắt cần tránh.
      http.get(`${BASE_URL}/v1/sessions/s1/seats`, () => HttpResponse.error()),
    );

    const snapshot = await fetchSeatMap(client, 's1', { data: seatMap, etag: '"7-user-1"' });

    expect(since).toBe('7');
    expect(snapshot.data.availabilityVersion).toBe(9);
    expect(snapshot.data.seats[0]?.status).toBe('HELD');
    expect(snapshot.data.standingZones).toBe(seatMap.standingZones);
    expect(snapshot.data.purchaseAllowance).toEqual({ limit: 8, used: 3, remaining: 5 });
  });

  it('backend báo resync: bỏ bản cũ, tải lại bản đầy đủ', async () => {
    server.use(
      http.get(`${BASE_URL}/v1/sessions/s1/seats/changes`, () =>
        HttpResponse.json({
          eventSessionId: 's1',
          availabilityVersion: 3,
          resync: true,
          seats: [],
          standingZones: null,
          purchaseAllowance: null,
        } satisfies SeatMapChanges),
      ),
      http.get(`${BASE_URL}/v1/sessions/s1/seats`, () =>
        HttpResponse.json({ ...seatMap, availabilityVersion: 3 }, { headers: { ETag: '"3-"' } }),
      ),
    );

    const snapshot = await fetchSeatMap(client, 's1', { data: seatMap, etag: '"7-user-1"' });

    expect(snapshot.data.availabilityVersion).toBe(3);
  });

  it('304 mà không có bản sao nào thì hỏi lại, lần này không kèm ETag', async () => {
    const seen: Array<string | null> = [];
    server.use(
      http.get(`${BASE_URL}/v1/sessions/s1/seats`, ({ request }) => {
        seen.push(request.headers.get('If-None-Match'));
        return seen.length === 1
          ? new HttpResponse(null, { status: 304 })
          : HttpResponse.json(seatMap, { headers: { ETag: '"7-user-1"' } });
      }),
    );

    // Không có bản sao nào để dùng lại, nên 304 ở đây là cache trung gian trả nhầm.
    const snapshot = await fetchSeatMap(client, 's1');

    expect(seen).toEqual([null, null]);
    expect(snapshot.data).toEqual(seatMap);
  });
});

describe('applySeatMapChanges', () => {
  const noChange: SeatMapChanges = {
    eventSessionId: 's1',
    availabilityVersion: 7,
    resync: false,
    seats: [],
    standingZones: null,
    purchaseAllowance: { limit: 8, used: 2, remaining: 6 },
  };

  it('không có gì đổi thì trả lại đúng object cũ (react-query không vẽ lại)', () => {
    expect(applySeatMapChanges(seatMap, noChange)).toBe(seatMap);
  });

  it('chỉ hạn mức đổi: cập nhật hạn mức, giữ nguyên mảng ghế', () => {
    const merged = applySeatMapChanges(seatMap, {
      ...noChange,
      purchaseAllowance: { limit: 8, used: 4, remaining: 4 },
    });
    expect(merged.purchaseAllowance?.used).toBe(4);
    expect(merged.seats).toBe(seatMap.seats);
  });

  it('thay vé đứng khi backend gửi bản mới', () => {
    const zones = [{ ...seatMap.standingZones[0]!, available: 336 }];
    const merged = applySeatMapChanges(seatMap, {
      ...noChange,
      availabilityVersion: 8,
      standingZones: zones,
    });
    expect(merged.standingZones).toEqual(zones);
    expect(merged.availabilityVersion).toBe(8);
  });

  it('ghế không đổi giữ nguyên tham chiếu; ghế đổi được thay theo id', () => {
    const other = { ...seatMap.seats[0]!, id: 'seat-2', seatCode: 'A-12-08' };
    const base = { ...seatMap, seats: [seatMap.seats[0]!, other] };
    const merged = applySeatMapChanges(base, {
      ...noChange,
      availabilityVersion: 8,
      seats: [{ ...other, status: 'SOLD', priceVnd: 900_000 }],
    });
    expect(merged.seats[0]).toBe(base.seats[0]);
    expect(merged.seats[1]).toMatchObject({ id: 'seat-2', status: 'SOLD', priceVnd: 900_000 });
    expect(merged.seats).toHaveLength(2);
  });
});

describe('placeHold', () => {
  it('gửi mảng rỗng thay vì bỏ trống, và kèm Idempotency-Key', async () => {
    let body: unknown = null;
    let key: string | null = null;

    server.use(
      http.post(`${BASE_URL}/v1/sessions/s1/holds`, async ({ request }) => {
        key = request.headers.get('Idempotency-Key');
        body = await request.json();
        return HttpResponse.json(
          {
            holdId: 'h1',
            expiresAt: '2026-11-01T12:05:00Z',
            seatIds: ['seat-1'],
            availabilityVersion: 8,
          },
          { status: 201 },
        );
      }),
    );

    const hold = await placeHold(client, 's1', { seatIds: ['seat-1'] }, 'key-1');

    expect(key).toBe('key-1');
    expect(body).toEqual({ seatIds: ['seat-1'], seatedZones: [], standing: [] });
    expect(hold.expiresAt).toBe('2026-11-01T12:05:00Z');
  });
});
