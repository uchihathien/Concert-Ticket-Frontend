/**
 * Giá và màu theo khu cho khối "Sơ đồ chỗ và giá vé" — dùng chung cho web và app mobile.
 *
 * Tệp này không import React hay DOM để app React Native lấy được qua `@nexaticket/ui/zone-pricing`
 * (như `format`, `tier-label`). Hai nền tảng gọi cùng các hàm này nên bảng giá, thứ tự khu, nhãn
 * hạng vé và màu từng khu luôn trùng nhau.
 */

/** Đủ phần của một suất diễn công khai mà bảng giá cần. */
export interface PricedSession {
  tiers: ReadonlyArray<{ zoneCode: string; zoneName: string; name: string; priceVnd: number }>;
}

/** Khoảng giá của một khu, gộp qua mọi suất. */
export interface ZonePrice {
  name: string;
  min: number;
  max: number;
  /** Tên hạng vé khác với tên khu (đã bỏ trùng), để hiện làm dòng phụ. */
  tiers: string[];
}

/**
 * Bảng màu hạng vé: đắt nhất dùng màu đầu tiên. Cùng bảng với mô hình 3D và sơ đồ mẫu để chấm màu
 * ở bảng giá, nền khu trên sơ đồ và khối khu trong 3D không lệch tông.
 */
export const ZONE_PALETTE = [
  '#f2e53a',
  '#3fb54a',
  '#3fc1c9',
  '#f58220',
  '#ec1e8c',
  '#a98bc9',
  '#2f55b5',
  '#b48a2c',
  '#a6d96a',
  '#e31b23',
] as const;

/**
 * Khoảng giá từng khu, gộp qua mọi suất. Một khu có thể mang giá khác nhau giữa các suất (suất cuối
 * tuần đắt hơn); hiện giá của riêng một suất là nói sai với người đang xem suất khác.
 */
export function summarizeZonePrices(sessions: ReadonlyArray<PricedSession>): Map<string, ZonePrice> {
  const byZone = new Map<string, ZonePrice>();
  for (const session of sessions) {
    for (const tier of session.tiers) {
      const current = byZone.get(tier.zoneCode);
      if (!current) {
        byZone.set(tier.zoneCode, {
          name: tier.zoneName,
          min: tier.priceVnd,
          max: tier.priceVnd,
          tiers: tier.name !== tier.zoneName ? [tier.name] : [],
        });
        continue;
      }
      if (tier.name !== tier.zoneName && !current.tiers.includes(tier.name)) {
        current.tiers.push(tier.name);
      }
      current.min = Math.min(current.min, tier.priceVnd);
      current.max = Math.max(current.max, tier.priceVnd);
    }
  }
  return byZone;
}

/** Cùng thứ tự với bảng "Thông tin vé": đắt trước, cùng giá thì theo tên khu tự nhiên. */
export function sortedZonePrices(byZone: ReadonlyMap<string, ZonePrice>): Array<[string, ZonePrice]> {
  return [...byZone.entries()].sort(
    (a, b) => b[1].min - a[1].min || a[1].name.localeCompare(b[1].name, 'vi', { numeric: true }),
  );
}

/**
 * Hai nhãn hạng vé có cùng nghĩa không — bỏ "Hạng"/"Vé" ở đầu, không phân biệt hoa thường. Tên khu
 * dạng "Tầng 2 · Hạng 1 Triệu" đã nêu hạng "Hạng 1 Triệu" nên cũng tính là trùng.
 */
export function sameTierLabel(tier: string, zoneName: string): boolean {
  const norm = (text: string) =>
    text
      .trim()
      .toLocaleLowerCase('vi')
      .replace(/^(hạng|vé)\s+/u, '')
      .replace(/\s+/g, ' ');
  const wanted = norm(tier);
  return norm(zoneName) === wanted || zoneName.split('·').some((part) => norm(part) === wanted);
}

/** Tên hạng vé đáng hiện làm dòng phụ — tức là nói thêm được điều gì so với tên khu. */
export function extraTierLabels(price: ZonePrice): string[] {
  return price.tiers.filter((tier) => !sameTierLabel(tier, price.name));
}

/**
 * Màu từng khu theo cùng quy tắc với mô hình 3D tự dựng từ mặt bằng (`venueFromFloorPlan`): một
 * hạng = một cặp (loại vé, giá thấp nhất của khu); hạng đắt nhất lấy màu đầu bảng.
 *
 * Chỉ tính các khu vẽ được (đường bao ≥ 3 điểm) và đang có giá — đúng tập khu mô hình 3D tô, để
 * cùng một sự kiện thì màu trên web và trên app như nhau.
 */
export function zoneColorsByPrice(
  zones: ReadonlyArray<{ zoneCode: string; kind: 'SEATED' | 'STANDING'; outline: ReadonlyArray<unknown> }>,
  prices: ReadonlyMap<string, ZonePrice>,
): Map<string, string> {
  const categoryOf = (kind: string, priceVnd: number) => `${kind}-${priceVnd}`;
  const categories = new Map<string, number>();
  for (const zone of zones) {
    const price = prices.get(zone.zoneCode);
    if (zone.outline.length >= 3 && price) categories.set(categoryOf(zone.kind, price.min), price.min);
  }
  const ranked = [...categories.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);

  const colors = new Map<string, string>();
  for (const zone of zones) {
    const price = prices.get(zone.zoneCode);
    if (zone.outline.length < 3 || !price) continue;
    const index = ranked.indexOf(categoryOf(zone.kind, price.min));
    colors.set(zone.zoneCode, ZONE_PALETTE[index % ZONE_PALETTE.length]!);
  }
  return colors;
}
