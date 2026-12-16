import type { FloorPlan } from '@nexaticket/ts-sdk';
import { describe, expect, it } from 'vitest';
import { autoPlacedZones, planGeometry, resolveSeatMapViews } from '../seat-map-views';
import arcPlaced from './fixtures/floor-plan-arc-placed.json';
import autoMixed from './fixtures/floor-plan-auto-mixed.json';
import autoSeated from './fixtures/floor-plan-auto-seated.json';

// Mặt bằng thật lấy từ API công khai (đã bỏ tên địa điểm): 34 khu ngồi do backend tự xếp, 21 khu
// ngồi + đứng tự xếp, và 6 dải cung do người dựng sơ đồ đặt.
const seated = autoSeated as unknown as FloorPlan;
const mixed = autoMixed as unknown as FloorPlan;
const arc = arcPlaced as unknown as FloorPlan;

function grid(
  zoneCode: string,
  originX: number,
  originY: number,
  rows: number,
  kind: 'SEATED' | 'STANDING' = 'SEATED',
) {
  const top = originY - 0.7;
  const bottom = originY + (rows - 1) * 1.4 + 0.7;
  return {
    zoneCode,
    name: zoneCode,
    kind,
    seatCount: rows * 10,
    layoutShape: 'GRID' as const,
    layout: {
      shape: 'GRID' as const,
      originX,
      originY,
      rotationDeg: 0,
      innerRadius: null,
      startAngleDeg: null,
      endAngleDeg: null,
    },
    outline: [
      { x: originX - 5, y: top },
      { x: originX + 5, y: top },
      { x: originX + 5, y: bottom },
      { x: originX - 5, y: bottom },
    ],
    seats: [],
  };
}

const stage = { shape: 'RECTANGLE' as const, x: 0, y: -7, width: 24, height: 4 };

describe('autoPlacedZones', () => {
  it('nhận ra toàn bộ một mặt bằng backend tự xếp', () => {
    expect(autoPlacedZones(seated).size).toBe(34);
    expect(autoPlacedZones(mixed).size).toBe(21);
  });

  it('không coi các dải cung đặt tay là tự xếp', () => {
    expect(autoPlacedZones(arc).size).toBe(0);
  });

  it('khu lưới đặt tay ngay trước sân khấu nhưng lệch chuỗi số tự xếp thì vẫn là đặt tay', () => {
    const plan = { stage, zones: [grid('VIP', 0, 0, 4), grid('THUONG', 0, 9, 6)] };
    expect(autoPlacedZones(plan).size).toBe(0);
    expect(planGeometry(plan)).toBe('placed');
  });

  it('khu đặt tay lệch tâm + các khu tự xếp bên dưới nó = tự xếp một phần', () => {
    // Khu cánh đặt tay ở bên phải, đáy 4 + 6×1.4 + 0.7 = 13.1; backend xếp tiếp từ 13.1 + 2.5.
    const wing = grid('CANH', 20, 4, 7);
    const first = grid('A', 0, 15.6, 3);
    const second = grid('B', 0, 15.6 + 2 * 1.4 + 2.5, 2);
    const plan = { stage, zones: [wing, first, second] };
    expect([...autoPlacedZones(plan)]).toEqual(['A', 'B']);
    expect(planGeometry(plan)).toBe('partial');
  });
});

describe('resolveSeatMapViews', () => {
  it('ảnh của ban tổ chức + mặt bằng tự xếp: chỉ ảnh, không 2D/3D giả định', () => {
    expect(
      resolveSeatMapViews({ seatMapImageUrl: 'https://x/y.jpg', floorPlan: seated }).views,
    ).toEqual(['image']);
  });

  it('mặt bằng tự xếp, không ảnh: không có sơ đồ nào (chỉ bảng giá)', () => {
    expect(resolveSeatMapViews({ floorPlan: seated }).views).toEqual([]);
    expect(resolveSeatMapViews({ floorPlan: mixed }).views).toEqual([]);
  });

  it('mặt bằng đặt tay có ghế ngồi: 2D rồi 3D', () => {
    expect(resolveSeatMapViews({ floorPlan: arc }).views).toEqual(['2d', '3d']);
  });

  it('ảnh + mặt bằng đặt tay: sơ đồ 2D bấm được là mặc định, ảnh xếp cuối', () => {
    expect(resolveSeatMapViews({ seatMapImageUrl: 'u', floorPlan: arc }).views).toEqual([
      '2d',
      '3d',
      'image',
    ]);
  });

  it('ảnh + mô hình dựng tay: 2D, 3D rồi mới tới ảnh', () => {
    expect(
      resolveSeatMapViews({ seatMapImageUrl: 'u', floorPlan: seated, handBuilt: true }).views,
    ).toEqual(['2d', '3d', 'image']);
  });

  it('chỉ có ảnh (khu tự xếp): ảnh vẫn hiện', () => {
    expect(resolveSeatMapViews({ seatMapImageUrl: 'u', floorPlan: seated }).views).toEqual([
      'image',
    ]);
  });

  it('toàn vé đứng: không vẽ hình tự sinh', () => {
    const standing = {
      stage,
      zones: [grid('GA', 12, 0, 3, 'STANDING'), grid('GA2', -12, 0, 3, 'STANDING')],
    };
    expect(resolveSeatMapViews({ floorPlan: standing }).views).toEqual([]);
  });

  it('tự xếp một phần: có 2D (kèm chú thích minh hoạ) nhưng không có 3D', () => {
    const wing = grid('CANH', 20, 4, 7);
    const first = grid('A', 0, 15.6, 3);
    const result = resolveSeatMapViews({ floorPlan: { stage, zones: [wing, first] } });
    expect(result.views).toEqual(['2d']);
    expect(result.illustrative).toBe(true);
  });

  it('mô hình dựng tay luôn có 2D và 3D', () => {
    expect(resolveSeatMapViews({ floorPlan: seated, handBuilt: true }).views).toEqual(['2d', '3d']);
  });

  it('không có mặt bằng: không có sơ đồ', () => {
    expect(resolveSeatMapViews({ floorPlan: null })).toMatchObject({ views: [], geometry: 'none' });
  });
});
