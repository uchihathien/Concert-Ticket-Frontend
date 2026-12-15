import { describe, expect, it } from 'vitest';
import {
  ZONE_PALETTE,
  extraTierLabels,
  sameTierLabel,
  sortedZonePrices,
  summarizeZonePrices,
  zoneColorsByPrice,
} from '../zone-pricing';

const tier = (zoneCode: string, zoneName: string, name: string, priceVnd: number) => ({
  zoneCode,
  zoneName,
  name,
  priceVnd,
});

describe('summarizeZonePrices', () => {
  it('gộp giá một khu qua mọi suất thành khoảng thấp–cao, không lặp tên hạng', () => {
    const prices = summarizeZonePrices([
      { tiers: [tier('A', 'Khu A', 'VIP', 2_000_000), tier('B', 'Khu B', 'Khu B', 500_000)] },
      { tiers: [tier('A', 'Khu A', 'VIP', 2_500_000), tier('A', 'Khu A', 'VIP sớm', 1_800_000)] },
    ]);
    expect(prices.get('A')).toEqual({ name: 'Khu A', min: 1_800_000, max: 2_500_000, tiers: ['VIP', 'VIP sớm'] });
    // Tên hạng trùng tên khu thì không thành dòng phụ.
    expect(prices.get('B')).toEqual({ name: 'Khu B', min: 500_000, max: 500_000, tiers: [] });
  });

  it('xếp đắt trước, cùng giá thì theo tên khu tự nhiên', () => {
    const prices = summarizeZonePrices([
      { tiers: [tier('K10', 'Khu 10', 'x', 100), tier('K2', 'Khu 2', 'x', 100), tier('V', 'VIP', 'x', 900)] },
    ]);
    expect(sortedZonePrices(prices).map(([code]) => code)).toEqual(['V', 'K2', 'K10']);
  });
});

describe('sameTierLabel / extraTierLabels', () => {
  it.each([
    ['DIAMOND', 'Diamond'],
    ['Hạng 3.5 Triệu', '3.5 Triệu'],
    ['Hạng 1 Triệu', 'Tầng 2 · Hạng 1 Triệu'],
    ['Trệt', 'Trệt · Hàng VIP trái (ghế 2–16)'],
  ])('"%s" trùng nghĩa với khu "%s"', (label, zone) => {
    expect(sameTierLabel(label, zone)).toBe(true);
  });

  it('giữ lại hạng nói thêm điều gì so với tên khu', () => {
    expect(sameTierLabel('Phụ thu Bến Thành', 'Bến Thành · Hàng 3')).toBe(false);
    expect(extraTierLabels({ name: 'Diamond', min: 1, max: 1, tiers: ['DIAMOND', 'Early bird'] })).toEqual([
      'Early bird',
    ]);
  });
});

describe('zoneColorsByPrice', () => {
  const box = [{}, {}, {}, {}];
  it('một màu cho mỗi cặp (loại vé, giá), đắt nhất lấy màu đầu bảng', () => {
    const prices = summarizeZonePrices([
      {
        tiers: [
          tier('A1', 'A1', 'a', 500),
          tier('A2', 'A2', 'a', 500),
          tier('V', 'V', 'v', 900),
          tier('S', 'S', 's', 500),
        ],
      },
    ]);
    const colors = zoneColorsByPrice(
      [
        { zoneCode: 'A1', kind: 'SEATED', outline: box },
        { zoneCode: 'S', kind: 'STANDING', outline: box },
        { zoneCode: 'V', kind: 'SEATED', outline: box },
        { zoneCode: 'A2', kind: 'SEATED', outline: box },
        // Không vẽ được thì không tô.
        { zoneCode: 'X', kind: 'SEATED', outline: [] },
      ],
      prices,
    );
    expect(colors.get('V')).toBe(ZONE_PALETTE[0]);
    expect(colors.get('A1')).toBe(ZONE_PALETTE[1]);
    expect(colors.get('A2')).toBe(ZONE_PALETTE[1]);
    // Cùng giá nhưng vé đứng là hạng khác.
    expect(colors.get('S')).toBe(ZONE_PALETTE[2]);
    expect(colors.has('X')).toBe(false);
  });
});
