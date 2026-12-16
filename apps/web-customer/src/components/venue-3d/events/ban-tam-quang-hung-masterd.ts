/**
 * QUANG HÙNG MASTERD — THE INITIAL FANCON "BẢN TÂM" — SECC, TP.HCM.
 *
 * Dựng lại từ sơ đồ chỗ của ban tổ chức: sân khấu tròn ở giữa hội trường, bốn khu đứng HỒNG TÂM ở
 * bốn góc quanh sân khấu, hai dãy lounge CỰC QUANG hai bên, các khối ghế CẬN TÂM / HỢP TÂM / BẢN
 * THỂ bao ngoài. Toạ độ đo thẳng trên ảnh sơ đồ (điểm ảnh, tâm sân khấu ở (868, 940), 20 px = 1 m)
 * — đủ để so sánh các khu với nhau, không phải bản đo đạc của SECC.
 *
 * Mã khu là mã tồn kho; sơ đồ ghi tên từng khối nên khớp thẳng. Riêng BẢN THỂ A3/A4 và HỢP TÂM
 * A2–A4 vẽ thành hai khối sát nhau cùng tên — gộp thành một khu.
 */

import type { Point2, VenueEvent3D } from '../types';
import { blocksToModel, rise, type PlanBlock } from './plan-helpers';

const CX = 868;
const CY = 940;
const PX_PER_M = 20;

/** Điểm ảnh sơ đồ → mét (x sang phải, z xuống dưới ảnh). */
const p = (x: number, y: number): Point2 => [(x - CX) / PX_PER_M, (y - CY) / PX_PER_M];
/** Khối chữ nhật theo hai góc trên ảnh. */
const box = (x0: number, y0: number, x1: number, y1: number): Point2[] => [
  p(x0, y0),
  p(x1, y0),
  p(x1, y1),
  p(x0, y1),
];

// Ghế bốn phía dốc lên dần khi ra xa sân khấu; mỗi phía chung một mặt nghiêng nên các khối liền
// nhau không bị bậc.
const WEST = rise(p(447, CY), [-1, 0], 0.12);
const EAST = rise(p(1298, CY), [1, 0], 0.12);
const NORTH = rise(p(CX, 573), [0, -1], 0.12);
const SOUTH = rise(p(CX, 1322), [0, 1], 0.12);

const seat = (code: string | null, polygon: Point2[], slope: PlanBlock['slope']): PlanBlock => ({
  code,
  kind: 'SEATED',
  polygon,
  slope,
});
const standing = (code: string, points: Array<[number, number]>): PlanBlock => ({
  code,
  kind: 'STANDING',
  polygon: points.map(([x, y]) => p(x, y)),
});

const blocks: PlanBlock[] = [
  // ── Bốn khu đứng quanh sân khấu ─────────────────────────────────────────
  standing('HT-3', [
    [497, 610],
    [772, 610],
    [772, 640],
    [610, 800],
    [555, 870],
    [497, 870],
  ]),
  standing('HT-2', [
    [972, 610],
    [1247, 610],
    [1247, 870],
    [1185, 870],
    [1130, 800],
    [972, 640],
  ]),
  standing('HT-4', [
    [497, 1000],
    [555, 1000],
    [610, 1090],
    [765, 1250],
    [765, 1275],
    [497, 1275],
  ]),
  standing('HT-1', [
    [1185, 1000],
    [1247, 1000],
    [1247, 1275],
    [972, 1275],
    [972, 1250],
    [1130, 1090],
  ]),

  // ── Lounge hai bên ──────────────────────────────────────────────────────
  seat('CQ-A', box(393, 655, 447, 1250), WEST),
  seat('CQ-B', box(1298, 655, 1357, 1250), EAST),

  // ── Phía tây ────────────────────────────────────────────────────────────
  seat('CT-A2', box(306, 727, 375, 945), WEST),
  seat('CT-A1', box(306, 962, 375, 1178), WEST),
  seat('HOP-A2', box(183, 727, 293, 945), WEST),
  seat('HOP-A1', box(183, 962, 293, 1178), WEST),
  seat('HOP-A4', box(230, 595, 375, 712), WEST),
  seat('HOP-A3', box(230, 1193, 375, 1310), WEST),
  seat('BT-A2', box(120, 595, 215, 712), WEST),
  seat('BT-A1', box(120, 1193, 215, 1310), WEST),
  seat('BT-A4', box(120, 490, 313, 580), WEST),
  seat('BT-A3', box(120, 1320, 313, 1410), WEST),
  { code: null, name: 'GUEST (không bán)', kind: 'SEATED', polygon: box(120, 727, 170, 1178) },

  // ── Phía đông ───────────────────────────────────────────────────────────
  seat('BT-B2', box(1390, 527, 1500, 600), EAST),
  seat('HOP-B2', box(1390, 612, 1500, 720), EAST),
  seat('CT-B2', box(1390, 735, 1470, 945), EAST),
  seat('CT-B1', box(1390, 962, 1470, 1175), EAST),
  seat('HOP-B1', box(1390, 1190, 1500, 1285), EAST),
  seat('BT-B1', box(1390, 1298, 1500, 1375), EAST),

  // ── Phía bắc (trên ảnh) ─────────────────────────────────────────────────
  seat('HOP-D3', box(447, 490, 612, 573), NORTH),
  seat('CT-D2', box(625, 515, 860, 573), NORTH),
  seat('HOP-D1', box(625, 490, 860, 513), NORTH),
  seat('CT-D1', box(875, 515, 1110, 573), NORTH),
  seat('HOP-D2', box(875, 490, 1110, 513), NORTH),
  seat('HOP-D4', box(1125, 490, 1298, 573), NORTH),

  // ── Phía nam (dưới ảnh) ─────────────────────────────────────────────────
  seat('HOP-C3', box(447, 1322, 612, 1410), SOUTH),
  seat('CT-C1', box(625, 1322, 860, 1382), SOUTH),
  seat('HOP-C1', box(625, 1384, 860, 1410), SOUTH),
  seat('CT-C2', box(875, 1322, 1110, 1382), SOUTH),
  seat('HOP-C2', box(875, 1384, 1110, 1410), SOUTH),
  seat('HOP-C4', box(1125, 1322, 1298, 1410), SOUTH),
];

/** Màu theo chú thích trên sơ đồ của ban tổ chức. */
const COLORS: Record<string, string> = {
  CQ: '#f5a442',
  CT: '#e5303a',
  HT: '#e0218a',
  HOP: '#3aa84a',
  BT: '#2a6fd6',
};

const { zones, categories } = blocksToModel(
  blocks,
  (code) => COLORS[code.split('-')[0]!] ?? '#8089a8',
);

/** Sân khấu tròn mười hai cạnh ở giữa hội trường. */
const STAGE: Point2[] = Array.from({ length: 12 }, (_, i): Point2 => {
  const a = (i * Math.PI) / 6 + Math.PI / 12;
  return [11.25 * Math.cos(a), 11.25 * Math.sin(a)];
});

export const banTamQuangHungMasterd: VenueEvent3D = {
  // Trùng slug của sự kiện trong catalog.
  id: 'ban-tam-quang-hung-masterd-fancon',
  title: 'QUANG HÙNG MASTERD — THE INITIAL FANCON "BẢN TÂM"',
  subtitle: 'SECC · TP.HCM · 09/01/2027',
  venueName: 'SECC',
  kind: 'indoor-arena',

  // Hội trường chữ nhật: siêu elip số mũ lớn gần như hình chữ nhật bao trọn các khối.
  bowl: { halfWidth: 38, halfLength: 25, exponent: 8 },
  tiers: {},

  stage: {
    focus: [0, 2.5, 0],
    platforms: [{ polygon: STAGE, height: 1.5 }],
    screens: [],
    rig: { center: [0, 0], size: [18, 18], height: 12 },
  },

  obstructions: [{ id: 'foh', name: 'FOH', center: p(1503, 952), size: [3.2, 15.8], height: 3 }],
  categories,
  zones,
  overview: { target: [0, 1, 4], distance: 90, polarDeg: 50 },
};
