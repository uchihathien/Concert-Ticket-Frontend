import { describe, expect, it } from 'vitest';
import { bindHandBuiltVenue } from '../binding';
import { fitOverviewDistance } from '../camera-fit';
import { getVenueEvent3D } from '../events';

/**
 * Mã khu tồn kho của các sự kiện có ghế trên prod (GET /v1/events/{slug}/floor-plan). Mỗi mô hình
 * dựng tay phải gắn ĐỦ các mã này — thiếu một mã là khách bấm khu đó ở bảng giá mà 3D không phản ứng.
 */
const ZONE_CODES: Record<string, string[]> = {
  'ban-tam-quang-hung-masterd-fancon': [
    'CQ-A',
    'CQ-B',
    'CT-A1',
    'CT-A2',
    'CT-B1',
    'CT-B2',
    'CT-C1',
    'CT-C2',
    'CT-D1',
    'CT-D2',
    'HT-1',
    'HT-2',
    'HT-3',
    'HT-4',
    'HOP-A1',
    'HOP-A2',
    'HOP-A3',
    'HOP-A4',
    'HOP-B1',
    'HOP-B2',
    'HOP-C1',
    'HOP-C2',
    'HOP-C3',
    'HOP-C4',
    'HOP-D1',
    'HOP-D2',
    'HOP-D3',
    'HOP-D4',
    'BT-A1',
    'BT-A2',
    'BT-A3',
    'BT-A4',
    'BT-B1',
    'BT-B2',
  ],
  'kosmik-live-concert-2026-hanoi-homecoming': [
    'NV-1',
    'NV-2',
    'SPS',
    'HNF-1',
    'HNF-2',
    'HOME-1',
    'HOME-2',
    'HOME-3',
    'HOME-4',
    'PC-1',
    'PC-2',
    'NCR-1',
    'NCR-2',
    'TD-1',
    'TD-2',
    'HS-1',
    'HS-2',
    'HNL-1',
    'HNL-2',
    'BK-1',
    'BK-2',
  ],
  'nhung-thanh-pho-mo-mang-summer-tour': [
    'STANDING-A',
    'STANDING-B',
    'SEATING-A',
    'SEATING-B',
    'SEATING-C',
  ],
  'demo-chong-dat-trung-mot-ghe': ['GHE'],
  'demo-show-gan-het-ve': ['GHE', 'DUNG'],
  'demo-dem-nhac-het-ve': ['GHE'],
  'demo-hoa-nhac-giang-sinh-som': ['VIP', 'THUONG', 'DUNG'],
  'demo-lien-hoan-ban-nhac-tre': ['VIP', 'THUONG', 'DUNG'],
  'demo-acoustic-night-sai-gon': ['VIP', 'THUONG', 'DUNG'],
  'demo-dem-nhac-mua-thu-ha-noi': ['VIP', 'THUONG', 'DUNG'],
};

describe.each(Object.entries(ZONE_CODES))('mô hình 3D %s', (slug, codes) => {
  const model = getVenueEvent3D(slug);

  it('tìm được theo slug', () => {
    expect(model).not.toBeNull();
  });

  it('gắn đủ mọi mã khu tồn kho, không thừa', () => {
    const binding = bindHandBuiltVenue(
      model!,
      codes.map((zoneCode) => ({ zoneCode, priceVnd: 1_000_000 })),
    )!;
    expect(binding).not.toBeNull();
    for (const code of codes) expect(binding.zoneIdFor(code), code).not.toBeNull();
    const modelled = model!.categories.map((category) => category.zoneCode).sort();
    expect(modelled).toEqual([...codes].sort());
  });

  it('mỗi khu là một đa giác hợp lệ, toàn cảnh có khoảng cách hữu hạn', () => {
    for (const zone of model!.zones) {
      if (zone.shape === 'floor') expect(zone.polygon.length, zone.id).toBeGreaterThanOrEqual(3);
    }
    const distance = fitOverviewDistance(model!, 16 / 10, 45);
    expect(Number.isFinite(distance)).toBe(true);
    expect(distance).toBeGreaterThan(10);
  });
});
