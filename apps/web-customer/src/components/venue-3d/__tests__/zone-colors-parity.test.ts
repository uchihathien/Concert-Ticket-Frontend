import type { FloorPlan, FloorPlanZone } from '@nexaticket/ts-sdk';
import { summarizeZonePrices, zoneColorsByPrice } from '@nexaticket/ui/zone-pricing';
import { describe, expect, it } from 'vitest';
import { bindFloorPlanVenue, zoneColorsOf } from '../binding';
import { venueFromFloorPlan } from '../fromFloorPlan';

/**
 * App mobile không có mô hình 3D, nên tô màu khu bằng `zoneColorsByPrice`. Web lấy màu từ chính mô
 * hình 3D (`zoneColorsOf`). Test này giữ hai đường cho ra CÙNG màu với mọi mặt bằng tự dựng — đổi
 * quy tắc chia hạng ở một bên mà quên bên kia thì đỏ ở đây.
 */
const box = (x0: number, x1: number, y0: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

function zone(zoneCode: string, kind: FloorPlanZone['kind'], outline: FloorPlanZone['outline']): FloorPlanZone {
  return {
    zoneCode,
    name: `Khu ${zoneCode}`,
    kind,
    seatCount: 100,
    layoutShape: 'GRID',
    layout: { shape: 'GRID', originX: 0, originY: 0, rotationDeg: null, innerRadius: null, startAngleDeg: null, endAngleDeg: null },
    outline,
    seats: [],
  };
}

const plan: FloorPlan = {
  venueId: 'v1',
  venueName: 'Sân thử',
  stage: { shape: 'RECTANGLE', x: 0, y: -7, width: 24, height: 4 },
  zones: [
    zone('GA', 'STANDING', box(-20, 20, -3, 10)),
    zone('VIP-T', 'SEATED', box(-20, -2, 11, 20)),
    zone('VIP-P', 'SEATED', box(2, 20, 11, 20)),
    zone('CAT1', 'SEATED', box(-15, 15, 21, 30)),
    zone('CAT2', 'SEATED', box(-15, 15, 31, 40)),
    zone('S2', 'STANDING', box(-15, 15, 41, 50)),
    zone('KHOA', 'SEATED', box(-15, 15, 51, 60)),
  ],
  bounds: { minX: -20, minY: -9, maxX: 20, maxY: 60 },
};

const t = (zoneCode: string, priceVnd: number) => ({ zoneCode, zoneName: `Khu ${zoneCode}`, name: zoneCode, priceVnd });

describe('màu khu: app mobile và mô hình 3D của web', () => {
  it('cho ra cùng một màu cho từng khu', () => {
    const prices = summarizeZonePrices([
      // Hai suất, giá khác nhau: màu theo giá THẤP nhất của khu, như mô hình 3D.
      { tiers: [t('GA', 800_000), t('VIP-T', 3_000_000), t('VIP-P', 3_000_000), t('CAT1', 1_500_000), t('S2', 1_500_000)] },
      { tiers: [t('GA', 600_000), t('CAT2', 900_000), t('CAT1', 1_200_000)] },
    ]);
    const pricing = plan.zones.flatMap((z) => {
      const price = prices.get(z.zoneCode);
      return price ? [{ zoneCode: z.zoneCode, priceVnd: price.min, kind: z.kind }] : [];
    });
    const venue = venueFromFloorPlan(plan, pricing, { id: 'x', title: 'x' });
    expect(venue).not.toBeNull();
    const fromModel = zoneColorsOf(bindFloorPlanVenue(venue!), prices.keys());

    const fromApp = zoneColorsByPrice(plan.zones, prices);
    expect(Object.fromEntries(fromApp)).toEqual(Object.fromEntries(fromModel));
    // Khu không có giá (KHOA) thì không tô ở cả hai.
    expect(fromApp.has('KHOA')).toBe(false);
  });
});
