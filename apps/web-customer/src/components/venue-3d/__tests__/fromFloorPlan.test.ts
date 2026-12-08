import type { FloorPlan, FloorPlanZone } from '@nexaticket/ts-sdk';
import { describe, expect, it } from 'vitest';
import { venueFromFloorPlan, type ZonePricing } from '../fromFloorPlan';
import { describeView, floorY, pointInPolygon, zoneViewpoint } from '../geometry';
import type { FloorZone } from '../types';

const box = (x0: number, x1: number, y0: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

function zone(
  zoneCode: string,
  kind: FloorPlanZone['kind'],
  outline: FloorPlanZone['outline'],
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
    outline,
    seats: [],
  };
}

/** Sân khấu ở một đầu: khu đứng sát sân khấu, rồi hai khán đài ngồi nối tiếp nhau. */
const concert: FloorPlan = {
  venueId: 'v1',
  venueName: 'Sân thử',
  stage: { shape: 'RECTANGLE', x: 0, y: -7, width: 24, height: 4 },
  zones: [
    zone('GA', 'STANDING', box(-20, 20, -3, 40)),
    zone('CAT1', 'SEATED', box(-15, 15, 41, 60)),
    zone('CAT2', 'SEATED', box(-15, 15, 61, 80)),
    zone('KHOA', 'SEATED', box(-15, 15, 81, 90)),
  ],
  bounds: { minX: -20, minY: -9, maxX: 20, maxY: 90 },
};

const pricing: ZonePricing[] = [
  { zoneCode: 'GA', priceVnd: 500_000, kind: 'STANDING' },
  { zoneCode: 'CAT1', priceVnd: 900_000, kind: 'SEATED' },
  { zoneCode: 'CAT2', priceVnd: 700_000, kind: 'SEATED' },
];

const meta = { id: 'su-kien-thu', title: 'Sự kiện thử' };

function floorZone(venue: NonNullable<ReturnType<typeof venueFromFloorPlan>>, id: string) {
  const found = venue.zones.find((candidate) => candidate.id === id);
  if (!found || found.shape !== 'floor') throw new Error(`Không có khu ${id}`);
  return found satisfies FloorZone;
}

describe('venueFromFloorPlan', () => {
  it('giữ nguyên zoneCode làm mã khu, và khu không có trong tồn kho thì không bán', () => {
    const venue = venueFromFloorPlan(concert, pricing, meta)!;

    expect(venue.zones.map((item) => item.id)).toEqual(['GA', 'CAT1', 'CAT2', 'KHOA']);
    expect(floorZone(venue, 'KHOA').categoryId).toBeNull();
    expect(floorZone(venue, 'GA').categoryId).not.toBeNull();
  });

  it('khu đứng nằm phẳng, khu ngồi dốc lên theo độ lùi khỏi sân khấu', () => {
    const venue = venueFromFloorPlan(concert, pricing, meta)!;
    const standing = floorZone(venue, 'GA');
    const seated = floorZone(venue, 'CAT1');
    const front = Math.min(...seated.polygon.map((point) => point[1]));
    const back = Math.max(...seated.polygon.map((point) => point[1]));

    expect(standing.polygon.every(([x, z]) => floorY(standing, x, z) === 0)).toBe(true);
    // Hàng ghế ngồi gần sân khấu nhất nằm sát mặt sân — dốc bắt đầu từ đó, không từ sân khấu.
    expect(floorY(seated, 0, front)).toBeCloseTo(0, 5);
    expect(floorY(seated, 0, back)).toBeGreaterThan(3);
  });

  it('hai khán đài nối tiếp liền thành một mặt dốc, không gãy bậc ở chỗ giáp ranh', () => {
    const venue = venueFromFloorPlan(concert, pricing, meta)!;
    const near = floorZone(venue, 'CAT1');
    const far = floorZone(venue, 'CAT2');
    const seam = Math.max(...near.polygon.map((point) => point[1]));

    expect(floorY(far, 0, seam)).toBeCloseTo(floorY(near, 0, seam), 5);
  });

  it('điểm cao nhất của khán phòng rất sâu vẫn không vượt trần', () => {
    const deep: FloorPlan = {
      ...concert,
      zones: [zone('XA', 'SEATED', box(-15, 15, 0, 400))],
      bounds: { minX: -15, minY: -9, maxX: 15, maxY: 400 },
    };
    const venue = venueFromFloorPlan(
      deep,
      [{ zoneCode: 'XA', priceVnd: 1, kind: 'SEATED' }],
      meta,
    )!;
    const only = floorZone(venue, 'XA');

    expect(Math.max(...only.polygon.map(([x, z]) => floorY(only, x, z)))).toBeLessThanOrEqual(
      20.001,
    );
  });

  it('sân khấu ở một đầu có màn LED; sân khấu giữa khán phòng thì không', () => {
    const arena: FloorPlan = {
      venueId: 'v2',
      venueName: 'Nhà thi đấu thử',
      stage: { shape: 'RECTANGLE', x: 0, y: 0, width: 28, height: 15 },
      zones: [
        zone('BAC', 'SEATED', box(-20, 20, -40, -12)),
        zone('NAM', 'SEATED', box(-20, 20, 12, 40)),
        zone('DONG', 'SEATED', box(20, 40, -10, 10)),
        zone('TAY', 'SEATED', box(-40, -20, -10, 10)),
      ],
      bounds: { minX: -40, minY: -40, maxX: 40, maxY: 40 },
    };

    expect(venueFromFloorPlan(concert, pricing, meta)!.stage.screens).toHaveLength(1);
    expect(venueFromFloorPlan(arena, [], meta)!.stage.screens).toHaveLength(0);
  });

  it('đặt mắt người xem TRONG khu, cao hơn mặt khu, và mô tả được góc nhìn', () => {
    const venue = venueFromFloorPlan(concert, pricing, meta)!;

    for (const id of ['GA', 'CAT1', 'CAT2']) {
      const target = floorZone(venue, id);
      const [x, y, z] = zoneViewpoint(venue, target).position;
      const view = describeView(venue, target);

      expect(pointInPolygon(x, z, target.polygon)).toBe(true);
      expect(y).toBeGreaterThan(floorY(target, x, z) + 1);
      expect(Number.isFinite(view.distanceM) && view.distanceM > 0).toBe(true);
      expect(view.angleDeg).toBeLessThan(15);
    }
  });

  it('mặt bằng không có khu nào vẽ được thì không dựng mô hình', () => {
    expect(venueFromFloorPlan({ ...concert, zones: [] }, pricing, meta)).toBeNull();
  });
});
