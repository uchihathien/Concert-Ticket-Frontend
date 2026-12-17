/**
 * NHỮNG THÀNH PHỐ MƠ MÀNG — SUMMER TOUR.
 *
 * Dựng lại từ sơ đồ của chương trình (ảnh vuông 2000 × 2000): sân khấu chữ T ở đầu khán phòng, hai
 * ô LIVE CAM hai bên, hai khu đứng STANDING A / B ôm lấy mũi sân khấu, hàng dưới là ba khối ghế
 * SEATING A – B – C với FOH khoét vào giữa SEATING B. Toạ độ đo thẳng trên ảnh (điểm ảnh, 40 px =
 * 1 m) — đủ để so sánh các khu với nhau, không phải bản đo đạc.
 *
 * Vì toạ độ lấy từ chính ảnh sơ đồ, `imagePlan` cho phép đặt các khu này đè đúng lên ảnh tĩnh để
 * khách bấm chọn khu ngay trên ảnh.
 */

import type { Point2, VenueEvent3D } from '../types';
import { blocksToModel, rise, type PlanBlock } from './plan-helpers';

const CX = 1000;
const CY = 930;
const PX_PER_M = 40;

/** Điểm ảnh sơ đồ → mét (x sang phải, z xuống dưới ảnh). */
const p = (x: number, y: number): Point2 => [(x - CX) / PX_PER_M, (y - CY) / PX_PER_M];
const poly = (points: Array<[number, number]>): Point2[] => points.map(([x, y]) => p(x, y));
const box = (x0: number, y0: number, x1: number, y1: number): Point2[] =>
  poly([
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]);

// Ba khối ghế dốc lên dần khi ra xa sân khấu, cùng một mặt nghiêng nên không bị bậc giữa các khối.
const SEATS_RISE = rise(p(CX, 1009), [0, 1], 0.1);

const blocks: PlanBlock[] = [
  {
    code: 'STANDING-A',
    name: 'STANDING A',
    kind: 'STANDING',
    polygon: poly([
      [466, 545],
      [919, 545],
      [919, 688],
      [971, 688],
      [971, 940],
      [466, 940],
    ]),
  },
  {
    code: 'STANDING-B',
    name: 'STANDING B',
    kind: 'STANDING',
    polygon: poly([
      [1095, 545],
      [1549, 545],
      [1549, 940],
      [1043, 940],
      [1043, 688],
      [1095, 688],
    ]),
  },
  {
    code: 'SEATING-A',
    name: 'SEATING A',
    kind: 'SEATED',
    polygon: box(202, 1009, 483, 1467),
    slope: SEATS_RISE,
  },
  {
    code: 'SEATING-B',
    name: 'SEATING B',
    kind: 'SEATED',
    polygon: poly([
      [530, 1009],
      [869, 1009],
      [869, 1151],
      [1128, 1151],
      [1128, 1009],
      [1470, 1009],
      [1470, 1467],
      [530, 1467],
    ]),
    slope: SEATS_RISE,
  },
  {
    code: 'SEATING-C',
    name: 'SEATING C',
    kind: 'SEATED',
    polygon: box(1518, 1012, 1799, 1467),
    slope: SEATS_RISE,
  },
];

/** Màu đúng như ảnh sơ đồ: hồng cho khu 699.000 đ, đỏ cho hai khối ghế 649.000 đ hai bên. */
const COLORS: Record<string, string> = {
  'STANDING-A': '#f4868f',
  'STANDING-B': '#f4868f',
  'SEATING-B': '#f4868f',
  'SEATING-A': '#e5485a',
  'SEATING-C': '#e5485a',
};

const { zones, categories } = blocksToModel(blocks, (code) => COLORS[code] ?? '#8089a8');

const STAGE_BLUE = '#8fa8e8';

/** Sân khấu chữ T: thanh ngang trên cùng và mũi sân khấu đâm xuống giữa hai khu đứng. */
const STAGE: Point2[] = poly([
  [753, 383],
  [1246, 383],
  [1246, 523],
  [1058, 523],
  [1058, 662],
  [954, 662],
  [954, 523],
  [753, 523],
]);

export const nhungThanhPhoMoMangSummerTour: VenueEvent3D = {
  // Trùng slug của sự kiện trong catalog.
  id: 'nhung-thanh-pho-mo-mang-summer-tour',
  title: 'NHỮNG THÀNH PHỐ MƠ MÀNG — SUMMER TOUR',
  subtitle: 'Sân khấu Mơ Màng · TP. Hồ Chí Minh',
  venueName: 'Sân khấu Mơ Màng',
  kind: 'indoor-arena',

  // Khán phòng chữ nhật (khung vàng trên ảnh): siêu elip số mũ lớn gần như hình chữ nhật.
  bowl: { halfWidth: 22, halfLength: 15.5, exponent: 10 },
  tiers: {},

  stage: {
    focus: [p(1000, 470)[0], 2.5, p(1000, 470)[1]],
    platforms: [
      { polygon: STAGE, height: 1.6, color: STAGE_BLUE },
      // Hai bục LIVE CAM — không bán vé.
      { polygon: box(686, 383, 741, 523), height: 1.2, color: STAGE_BLUE },
      { polygon: box(1261, 383, 1317, 523), height: 1.2, color: STAGE_BLUE },
    ],
    screens: [{ center: [p(1000, 383)[0], 7, p(1000, 383)[1] - 0.3], size: [10, 5] }],
    rig: { center: p(1000, 453), size: [13, 4], height: 10 },
    label: { text: 'NTPMM STAGE', at: p(1000, 453), size: 1.4 },
  },

  obstructions: [
    {
      id: 'foh',
      name: 'FOH',
      center: p(1000, 1060),
      size: [(1076 - 923) / PX_PER_M, (1107 - 1012) / PX_PER_M],
      height: 2.6,
    },
  ],
  categories,
  zones,
  overview: { target: [0, 1, 1], distance: 62, polarDeg: 52 },
  imagePlan: { width: 2000, height: 2000, origin: [CX, CY], pxPerMeter: PX_PER_M },
};
