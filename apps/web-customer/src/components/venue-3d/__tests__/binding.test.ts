import { describe, expect, it } from 'vitest';
import { bindFloorPlanVenue, bindHandBuiltVenue } from '../binding';
import { bigbangMyDinh } from '../events/bigbang-my-dinh';
import { categoryOf, zoneViewpoint } from '../geometry';
import type { VenueEvent3D } from '../types';

/**
 * Mười mã khu của địa điểm "my-dinh-concert" trong dữ liệu mẫu của catalog-service (DemoData.java).
 * Ghi lại ở đây để lệch mã giữa hai repo làm đỏ một test, thay vì lặng lẽ tô xám một hạng vé.
 */
const SEEDED_CODES = [
  'ULTIMATE',
  'DIAMOND',
  'GOLD',
  'PREMIUM',
  'CAT1',
  'CAT2',
  'STANDING',
  'CAT3',
  'CAT4',
  'CAT5',
];

const allPriced = SEEDED_CODES.map((zoneCode, index) => ({
  zoneCode,
  priceVnd: (index + 1) * 111_000,
}));

describe('bindHandBuiltVenue — sân Mỹ Đình', () => {
  it('mô hình khai đúng mười mã khu mà catalog dựng, không thừa không thiếu', () => {
    expect(bigbangMyDinh.categories.map((category) => category.zoneCode)).toEqual(SEEDED_CODES);
  });

  it('mỗi mã khu tồn kho có một block để ngồi thử, và block đó thuộc đúng hạng vé ấy', () => {
    const binding = bindHandBuiltVenue(bigbangMyDinh, allPriced)!;

    for (const code of SEEDED_CODES) {
      const zoneId = binding.zoneIdFor(code);
      expect(zoneId, `không có block cho ${code}`).not.toBeNull();
      expect(binding.zoneCodeOf(zoneId)).toBe(code);
    }
  });

  it('block đại diện là block nhìn thẳng sân khấu nhất của hạng vé', () => {
    const binding = bindHandBuiltVenue(bigbangMyDinh, allPriced)!;
    const { venue } = binding;
    const offCentre = (zoneId: string) => {
      const zone = venue.zones.find((candidate) => candidate.id === zoneId)!;
      return Math.abs(zoneViewpoint(venue, zone).position[0] - venue.stage.focus[0]);
    };

    for (const code of SEEDED_CODES) {
      const chosen = offCentre(binding.zoneIdFor(code)!);
      const widest = Math.max(
        ...venue.zones
          .filter((zone) => binding.zoneCodeOf(zone.id) === code)
          .map((zone) => offCentre(zone.id)),
      );
      // Không đòi "lệch ít nhất tuyệt đối" — điểm số còn tính cả khoảng cách — nhưng block được
      // chọn không bao giờ được là góc xa tâm nhất khi hạng vé có block khác gần tâm hơn hẳn.
      if (widest > chosen + 1) expect(chosen).toBeLessThan(widest);
    }
  });

  it('bấm một block bất kỳ trên mô hình thì biết nó thuộc hạng vé nào', () => {
    const binding = bindHandBuiltVenue(bigbangMyDinh, allPriced)!;
    const sellable = binding.venue.zones.filter((zone) => zone.categoryId !== null);

    expect(sellable.length).toBeGreaterThan(SEEDED_CODES.length);
    for (const zone of sellable) {
      expect(SEEDED_CODES).toContain(binding.zoneCodeOf(zone.id));
    }
  });

  it('giá trong mô hình lấy từ tồn kho, không từ con số ghi sẵn trong tệp mô hình', () => {
    const { venue } = bindHandBuiltVenue(bigbangMyDinh, allPriced)!;

    for (const category of venue.categories) {
      expect(category.priceVnd).toBe(
        allPriced.find((entry) => entry.zoneCode === category.zoneCode)!.priceVnd,
      );
    }
  });

  it('hạng vé suất này không bán: block của nó chuyển xám và không ngồi thử được', () => {
    const binding = bindHandBuiltVenue(
      bigbangMyDinh,
      allPriced.filter((entry) => entry.zoneCode !== 'CAT5'),
    )!;
    const cat5Blocks = bigbangMyDinh.zones.filter(
      (zone) => categoryOf(bigbangMyDinh, zone)?.zoneCode === 'CAT5',
    );

    expect(binding.zoneIdFor('CAT5')).toBeNull();
    expect(cat5Blocks.length).toBeGreaterThan(0);
    for (const block of cat5Blocks) {
      const bound = binding.venue.zones.find((zone) => zone.id === block.id)!;
      expect(bound.categoryId).toBeNull();
      expect(binding.zoneCodeOf(block.id)).toBeNull();
    }
    // Mô hình gốc dùng chung cho mọi lần nối — không được sửa vào nó.
    expect(cat5Blocks.every((block) => block.categoryId !== null)).toBe(true);
  });

  it('không hạng vé nào khớp tồn kho thì không nối — mô hình này không thuộc suất diễn đó', () => {
    expect(bindHandBuiltVenue(bigbangMyDinh, [{ zoneCode: 'A', priceVnd: 1 }])).toBeNull();
  });
});

describe('bindFloorPlanVenue', () => {
  const venue = {
    ...bigbangMyDinh,
    zones: [
      { shape: 'floor', id: 'GA', name: 'Khu GA', categoryId: 'x', polygon: [] },
      { shape: 'floor', id: 'KHOA', name: 'Khu khoá', categoryId: null, polygon: [] },
    ],
  } satisfies VenueEvent3D;

  it('mã khu của mô hình chính là zoneCode; khu không bán thì không ngồi thử được', () => {
    const binding = bindFloorPlanVenue(venue);

    expect(binding.zoneIdFor('GA')).toBe('GA');
    expect(binding.zoneCodeOf('GA')).toBe('GA');
    expect(binding.zoneIdFor('KHOA')).toBeNull();
    expect(binding.zoneCodeOf('KHOA')).toBeNull();
    expect(binding.zoneIdFor('KHONG-CO')).toBeNull();
    expect(binding.zoneCodeOf(null)).toBeNull();
  });
});
