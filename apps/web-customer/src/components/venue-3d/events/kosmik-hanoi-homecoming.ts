/**
 * SPACESPEAKERS LIVE CONCERT IN HANOI: HOMECOMING — KOSMIK — VEC (Trung tâm Triển lãm Việt Nam).
 *
 * Dựng lại từ sơ đồ chỗ của ban tổ chức. Sơ đồ gốc là ảnh phối cảnh, nên mặt bằng dưới đây được
 * quy về nhìn từ trên xuống, đơn vị mét, theo thứ tự và tỷ lệ các khối trên ảnh:
 * - sân khấu chính phía trước, catwalk giữa chạy ra một bục hình thoi;
 * - "Phố đi bộ" là lối đi chữ U quanh khu đứng phía trước (sân khấu tương tác, không bán vé), hai
 *   "Trạm dừng chân" hai bên;
 * - trong chữ U: HOME 1–4 sát catwalk, HOA SỮA, HƯƠNG NGỌC LAN ra hai bên;
 * - sau chữ U: BÂNG KHUÂNG, lounge NGƯỜI VIỆT, tháp FOH; cuối hội trường: khán đài SPACESPEAKERS
 *   và HANOI FLOW;
 * - hai cánh: khán đài TRÀ ĐÁ, PHỐ CỔ, NEM CHUA RÁN.
 * Kích thước là ước lượng — đủ để so sánh các khu với nhau, không phải bản đo đạc của VEC.
 */

import type { Point2, VenueEvent3D } from '../types';
import { blocksToModel, mirrorX, rect, rise, type PlanBlock } from './plan-helpers';

const seat = (code: string, polygon: Point2[], slope?: PlanBlock['slope']): PlanBlock => ({
  code,
  kind: 'SEATED',
  polygon,
  slope,
});
const standing = (code: string, polygon: Point2[]): PlanBlock => ({
  code,
  kind: 'STANDING',
  polygon,
});

/** Khán đài hai cánh dốc lên ra phía tường; khán đài cuối dốc lên ra phía sau. */
const WEST_STAND = rise([-23, 0], [-1, 0], 0.35);
const EAST_STAND = rise([23, 0], [1, 0], 0.35);
const BACK_STAND = rise([0, 29], [0, 1], 0.3);

/** Khối bên trái; khối bên phải là ảnh gương, mã số 2 (hoặc 2/4 với HOME). */
const pairs: Array<[left: PlanBlock, rightCode: string]> = [
  // Trong chữ U
  [standing('HNL-1', rect(-19.5, -15.5, 1, 15.5)), 'HNL-2'],
  [standing('HS-1', rect(-15, -9.5, 1, 15.5)), 'HS-2'],
  [standing('HOME-1', rect(-9, -1.5, 1, 6.5)), 'HOME-2'],
  [
    standing('HOME-3', [
      [-9, 7.5],
      [-3, 7.5],
      [-3, 10],
      [-1.5, 12.5],
      [-1.5, 15.5],
      [-9, 15.5],
    ]),
    'HOME-4',
  ],
  // Sau chữ U
  [standing('BK-1', rect(-20, -8.5, 19, 27.5)), 'BK-2'],
  [seat('NV-1', rect(-8, -1.4, 19, 27)), 'NV-2'],
  // Khán đài cuối
  [seat('HNF-1', rect(-21, -11, 30, 37), BACK_STAND), 'HNF-2'],
  // Hai cánh
  [seat('TD-1', rect(-31, -23, -1, 6.5), WEST_STAND), 'TD-2'],
  [seat('PC-1', rect(-31, -23, 6.5, 13), WEST_STAND), 'PC-2'],
  [seat('NCR-1', rect(-30, -23, 13, 21), WEST_STAND), 'NCR-2'],
];

const blocks: PlanBlock[] = [
  ...pairs.map(([left]) => left),
  ...pairs.map(([left, rightCode]): PlanBlock => ({
    ...left,
    code: rightCode,
    polygon: mirrorX(left.polygon),
    slope: left.slope === WEST_STAND ? EAST_STAND : left.slope,
  })),
  seat('SPS', rect(-8, 8, 29, 38), BACK_STAND),
];

/** Màu theo chú thích trên sơ đồ của ban tổ chức. */
const COLORS: Record<string, string> = {
  NV: '#e2ee6a',
  SPS: '#3fd1b0',
  HNF: '#2f7d5a',
  PC: '#6ec3ea',
  NCR: '#c77ad6',
  TD: '#5cae62',
  HOME: '#e5483f',
  HS: '#eadcb0',
  HNL: '#f08a5d',
  BK: '#2f56c9',
};

const { zones, categories } = blocksToModel(
  blocks,
  (code) => COLORS[code.split('-')[0]!] ?? '#8089a8',
);

/** Lối đi "Phố đi bộ" chữ U: một nhánh trái, nhánh ngang phía sau, nhánh phải. */
const WALK_LEFT = rect(-21.5, -20.2, 0, 17.5);
const WALK: Point2[][] = [WALK_LEFT, rect(-20.2, 20.2, 16.3, 17.5), mirrorX(WALK_LEFT)];
const REST_STOP = rect(-23.6, -21.5, 9.5, 12);

export const kosmikHanoiHomecoming: VenueEvent3D = {
  // Trùng slug của sự kiện trong catalog.
  id: 'kosmik-live-concert-2026-hanoi-homecoming',
  title: 'KOSMIK — SPACESPEAKERS LIVE CONCERT IN HANOI: HOMECOMING',
  subtitle: 'VEC · Hà Nội · 12/12/2026',
  venueName: 'Trung tâm Triển lãm Việt Nam (VEC)',
  kind: 'indoor-arena',

  bowl: { halfWidth: 34, halfLength: 26, exponent: 8 },
  tiers: {},

  stage: {
    focus: [0, 3, -3],
    platforms: [
      {
        polygon: [
          [-17, -9],
          [17, -9],
          [17, -2],
          [12, 0],
          [-12, 0],
          [-17, -2],
        ],
        height: 1.8,
      },
      { polygon: rect(-1, 1, 0, 8), height: 1.4 },
      {
        polygon: [
          [0, 7.8],
          [2.2, 10],
          [0, 12.2],
          [-2.2, 10],
        ],
        height: 1.4,
      },
      ...WALK.map((polygon) => ({ polygon, height: 0.5, color: '#4a3a8c' })),
      { polygon: REST_STOP, height: 0.8, color: '#7a5ae0' },
      { polygon: mirrorX(REST_STOP), height: 0.8, color: '#7a5ae0' },
    ],
    screens: [
      { center: [0, 9, -9.5], size: [16, 8] },
      { center: [-22, 6, -6], size: [8, 4.5] },
      { center: [22, 6, -6], size: [8, 4.5] },
    ],
    rig: { center: [0, -5], size: [34, 9], height: 14 },
  },

  obstructions: [{ id: 'foh', name: 'FOH', center: [0, 23.5], size: [2.4, 4], height: 3 }],
  categories,
  zones,
  overview: { target: [0, 1, 10], distance: 90, polarDeg: 50 },
};
