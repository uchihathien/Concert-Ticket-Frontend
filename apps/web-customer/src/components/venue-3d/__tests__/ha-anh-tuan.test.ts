import { describe, expect, it } from 'vitest';
import { bindHandBuiltVenue } from '../binding';
import { fitOverviewDistance } from '../camera-fit';
import { getVenueEvent3D } from '../events';

// Mã khu tồn kho của suất diễn trên prod (GET /v1/events/ha-anh-tuan-circus-of-friends/floor-plan).
const ZONE_CODES = [
  ...['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'VIP', 'A1', 'A2'].map((c) => `HAT20-${c}`),
  'SOULMATE-A3',
  'SOULMATE-A4',
  'BUDDY-B0',
  'BUDDY-B1',
  'BUDDY-B2',
  ...['B0', 'B1', 'B2', 'C1', 'C2'].map((c) => `COMPANION-${c}`),
  ...['B0', 'B1', 'B2', 'C3-1', 'C3-2', 'C4-1', 'C4-2'].map((c) => `FRIEND-${c}`),
  ...['C3', 'C4', 'D1', 'D2'].map((c) => `FELLOW-${c}`),
];

describe('mô hình 3D Hà Anh Tuấn — Circus of Friends', () => {
  const model = getVenueEvent3D('ha-anh-tuan-circus-of-friends')!;

  it('tìm được theo slug của sự kiện', () => {
    expect(model).not.toBeNull();
  });

  it('mỗi mã khu tồn kho có đúng một khối trên mô hình, không thừa không thiếu', () => {
    expect(ZONE_CODES).toHaveLength(32);
    const binding = bindHandBuiltVenue(
      model,
      ZONE_CODES.map((zoneCode) => ({ zoneCode, priceVnd: 1 })),
    )!;
    for (const code of ZONE_CODES) expect(binding.zoneIdFor(code), code).not.toBeNull();
    const sold = model.zones.filter((zone) => zone.categoryId !== null);
    expect(sold.map((zone) => zone.name).sort()).toEqual([...ZONE_CODES].sort());
  });

  it('các khối cùng một tầng không chồng lên nhau', () => {
    const stands = model.zones.flatMap((zone) => (zone.shape === 'stand' ? [zone] : []));
    for (const a of stands) {
      for (const b of stands) {
        if (a === b || a.tier !== b.tier) continue;
        const [a0, a1] = a.rows ?? [0, 1];
        const [b0, b1] = b.rows ?? [0, 1];
        const rowsOverlap = a0 < b1 && b0 < a1;
        const angleOverlap = a.fromDeg < b.toDeg && b.fromDeg < a.toDeg;
        expect(rowsOverlap && angleOverlap, `${a.name} chồng ${b.name}`).toBe(false);
      }
    }
  });

  it('toàn cảnh canh theo vành khán đài ngoài, không chỉ lòng chảo nhỏ ở giữa', () => {
    const venue = getVenueEvent3D('ha-anh-tuan-circus-of-friends')!;
    const framed = fitOverviewDistance(venue, 16 / 10, 45);
    const bowlOnly = fitOverviewDistance(
      { ...venue, overview: { ...venue.overview, frame: undefined } },
      16 / 10,
      45,
    );
    expect(framed).toBeGreaterThan(bowlOnly * 2);
  });
});
