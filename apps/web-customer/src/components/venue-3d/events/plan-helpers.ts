/**
 * Công cụ chung cho mô hình dựng tay mà mọi khu là mặt sàn (đa giác), không phải khán đài vòng cung:
 * hội trường triển lãm, nhà hát hộp đen — nơi sơ đồ của ban tổ chức là các khối chữ nhật.
 *
 * Mỗi khu mang đúng một mã khu tồn kho và có hạng vé riêng mang mã đó, nên `binding.ts` nối thẳng
 * mã khu ↔ khối. Giá trong mô hình chỉ là chỗ giữ: giá thật luôn lấy từ tồn kho.
 */

import type { FloorZone, Point2, TicketCategory, VenueZone } from '../types';

export const rect = (x0: number, x1: number, z0: number, z1: number): Point2[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];

/** Ảnh gương qua trục dọc sân khấu (x → −x), giữ chiều đi của đa giác. */
export const mirrorX = (polygon: Point2[]): Point2[] =>
  polygon.map(([x, z]): Point2 => [-x, z]).reverse();

export interface PlanBlock {
  /** Mã khu tồn kho; `null` là khối không bán (vẫn vẽ màu xám). */
  code: string | null;
  /** Tên hiện trên mô hình; mặc định là mã khu. */
  name?: string;
  kind: 'SEATED' | 'STANDING';
  polygon: Point2[];
  /** Mặt nghiêng của khối ghế (xem `FloorZone.slope`). */
  slope?: FloorZone['slope'];
  note?: string;
}

/** Mặt nghiêng đi lên theo hướng `dir`, bắt đầu cao 0 tại `from`. */
export const rise = (from: Point2, dir: Point2, perMeter: number): FloorZone['slope'] => ({
  from,
  dir,
  perMeter,
});

/** Dựng khu và hạng vé từ danh sách khối; `colorOf` nhận mã khu, trả màu hạng vé theo sơ đồ. */
export function blocksToModel(
  blocks: PlanBlock[],
  colorOf: (code: string) => string,
): { zones: VenueZone[]; categories: TicketCategory[] } {
  let closed = 0;
  const zones = blocks.map((block): FloorZone => ({
    shape: 'floor',
    id: block.code ? block.code.toLowerCase() : `closed-${(closed += 1)}`,
    name: block.name ?? block.code ?? 'Không mở bán',
    categoryId: block.code ? block.code.toLowerCase() : null,
    polygon: block.polygon,
    slope: block.slope,
    note: block.note,
  }));
  const seen = new Set<string>();
  const categories = blocks.flatMap((block): TicketCategory[] => {
    if (!block.code || seen.has(block.code)) return [];
    seen.add(block.code);
    return [
      {
        id: block.code.toLowerCase(),
        zoneCode: block.code,
        name: block.name ?? block.code,
        color: colorOf(block.code),
        priceVnd: 0,
        kind: block.kind,
      },
    ];
  });
  return { zones, categories };
}
