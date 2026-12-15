/**
 * Nối MÃ KHU CỦA TỒN KHO với KHU TRONG MÔ HÌNH 3D.
 *
 * Màn chọn vé và bảng giá nói bằng `zoneCode` — thứ khách thật sự mua. Khung 3D nói bằng mã khu
 * của mô hình. Hai thứ đó trùng nhau khi mô hình dựng từ mặt bằng (mỗi khu mặt bằng thành đúng
 * một khu 3D), nhưng KHÔNG trùng với mô hình dựng tay: sân Mỹ Đình bán mười hạng vé, còn mô hình
 * chia chúng thành hơn bảy mươi block khán đài, vì một hạng vé trải từ sát sân khấu ra tận góc sân
 * và mỗi chỗ cho một góc nhìn khác hẳn.
 *
 * Lớp này che chỗ lệch đó: nơi gọi chỉ biết `zoneCode`, còn "hạng vé này thì ngồi thử ở block
 * nào" và "block khách vừa bấm thuộc hạng vé nào" được trả lời ở đây.
 */

import { zoneViewpoint } from './geometry';
import type { VenueEvent3D } from './types';

export interface Venue3DBinding {
  venue: VenueEvent3D;
  /** Mô hình dựng tự động từ mặt bằng, hay dựng tay theo sơ đồ chỗ của chương trình. */
  source: 'floor-plan' | 'hand-built';
  /** Khu của mô hình để ngồi thử khi khách chọn một mã khu tồn kho; `null` nếu mô hình không có. */
  zoneIdFor: (zoneCode: string) => string | null;
  /** Mã khu tồn kho mà một khu của mô hình thuộc về; `null` với khu không bán. */
  zoneCodeOf: (zoneId: string | null) => string | null;
}

/** Mô hình dựng từ mặt bằng: mã khu của mô hình chính là `zoneCode`. */
export function bindFloorPlanVenue(venue: VenueEvent3D): Venue3DBinding {
  const sellable = new Set(
    venue.zones.filter((zone) => zone.categoryId !== null).map((zone) => zone.id),
  );
  const pass = (id: string | null) => (id !== null && sellable.has(id) ? id : null);
  return { venue, source: 'floor-plan', zoneIdFor: pass, zoneCodeOf: pass };
}

/**
 * Mô hình dựng tay, nối vào tồn kho qua `TicketCategory.zoneCode`.
 *
 * Giá lấy từ tồn kho chứ không từ tệp mô hình: mô hình ghi giá lúc dựng, còn ban tổ chức đổi giá
 * thì chỉ đổi ở tồn kho — và một nhãn giá trong khung 3D lệch với bảng giá ngay bên cạnh là thứ
 * khách thấy đầu tiên. Hạng vé nào suất này không bán thì các block của nó chuyển sang xám.
 *
 * @returns `null` khi không hạng vé nào của mô hình khớp tồn kho — mô hình không thuộc về suất
 *   diễn này, và nơi gọi nên quay về mô hình dựng từ mặt bằng.
 */
export function bindHandBuiltVenue(
  model: VenueEvent3D,
  pricing: Array<{ zoneCode: string; priceVnd: number }>,
): Venue3DBinding | null {
  const priced = new Map(pricing.map((entry) => [entry.zoneCode, entry.priceVnd]));
  const sold = model.categories.flatMap((category) => {
    const priceVnd = category.zoneCode ? priced.get(category.zoneCode) : undefined;
    return priceVnd === undefined ? [] : [{ ...category, priceVnd }];
  });
  if (sold.length === 0) return null;

  const codeByCategory = new Map(sold.map((category) => [category.id, category.zoneCode!]));
  const venue: VenueEvent3D = {
    ...model,
    categories: sold,
    zones: model.zones.map((zone) =>
      zone.categoryId !== null && !codeByCategory.has(zone.categoryId)
        ? { ...zone, categoryId: null }
        : zone,
    ),
  };

  // Block đại diện của một hạng vé: block nhìn thẳng sân khấu nhất, và trong những block như thế
  // thì block gần nhất. Khách bấm "CAT 1" trong bảng giá là muốn biết chỗ CAT 1 điển hình trông
  // ra sao — không phải góc xấu nhất của hạng vé đó. Muốn xem block khác thì bấm thẳng lên mô hình.
  const [focusX, , focusZ] = venue.stage.focus;
  const representative = new Map<string, { id: string; score: number }>();
  const codeByZone = new Map<string, string>();
  for (const zone of venue.zones) {
    const code = zone.categoryId === null ? undefined : codeByCategory.get(zone.categoryId);
    if (!code) continue;
    codeByZone.set(zone.id, code);
    const [x, , z] = zoneViewpoint(venue, zone).position;
    const score = Math.abs(x - focusX) * 4 + Math.hypot(x - focusX, z - focusZ);
    const best = representative.get(code);
    if (!best || score < best.score) representative.set(code, { id: zone.id, score });
  }

  return {
    venue,
    source: 'hand-built',
    zoneIdFor: (zoneCode) => representative.get(zoneCode)?.id ?? null,
    zoneCodeOf: (zoneId) => (zoneId === null ? null : (codeByZone.get(zoneId) ?? null)),
  };
}

/**
 * Màu hạng vé của từng khu tồn kho, đọc thẳng từ mô hình 3D đã dựng.
 *
 * Lấy từ mô hình chứ không tự chia màu lại: đó là cách DUY NHẤT để chấm màu ở bảng giá, nền khu
 * trên sơ đồ 2D và khối khu trong góc nhìn 3D luôn cùng một màu — kể cả mô hình dựng tay, nơi màu
 * do người dựng chọn chứ không theo bảng màu mặc định. Khu không có trong mô hình thì không có màu.
 */
export function zoneColorsOf(binding: Venue3DBinding, zoneCodes: Iterable<string>): Map<string, string> {
  const zoneById = new Map(binding.venue.zones.map((zone) => [zone.id, zone]));
  const colorOf = new Map(binding.venue.categories.map((category) => [category.id, category.color]));
  const colors = new Map<string, string>();
  for (const code of zoneCodes) {
    const id = binding.zoneIdFor(code);
    const categoryId = id ? zoneById.get(id)?.categoryId : null;
    const color = categoryId ? colorOf.get(categoryId) : undefined;
    if (color) colors.set(code, color);
  }
  return colors;
}
