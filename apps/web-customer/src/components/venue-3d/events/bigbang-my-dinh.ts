/**
 * BIGBANG 2026–2027 WORLD TOUR · XX : COSMOS — Sân Mỹ Đình, Hà Nội.
 *
 * Dựng lại từ sơ đồ chỗ của ban tổ chức: sân khấu ở đầu bắc với đường catwalk chữ V kéo ra giữa
 * sân, mười hạng vé, tháp FOH và ba tháp loa trễ. Kích thước là ƯỚC LƯỢNG theo tỷ lệ trên sơ đồ và
 * kích cỡ thật của một sân có đường chạy — đủ để so sánh các khu với nhau, không phải bản đo đạc.
 */

import type { Point2, StandZone, VenueEvent3D, VenueZone } from '../types';

const rect = (x0: number, x1: number, z0: number, z1: number): Point2[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];

const mirror = (polygon: Point2[]): Point2[] => polygon.map(([x, z]): Point2 => [-x, z]).reverse();

/** Hai mút cạnh tây của chữ V: từ góc sân khấu chính tới mũi catwalk. */
const V_START: Point2 = [-24, -62];
const V_TIP: Point2 = [0, -20];
const V_LENGTH = Math.hypot(V_TIP[0] - V_START[0], V_TIP[1] - V_START[1]);

/**
 * Một dải chạy dọc cạnh chữ V: `t` là quãng dọc theo cạnh, `o` là độ lùi ra phía ngoài (mét).
 *
 * Các khu Diamond 1–6 nằm xiên theo catwalk chứ không thẳng hàng với sân — tả chúng bằng toạ độ
 * dọc/ngang của chính cạnh ấy thì bốn con số là đủ, thay vì tám toạ độ tính tay cho mỗi khu.
 */
function alongV(t0: number, t1: number, o0: number, o1: number): Point2[] {
  const ux = (V_TIP[0] - V_START[0]) / V_LENGTH;
  const uz = (V_TIP[1] - V_START[1]) / V_LENGTH;
  const at = (t: number, o: number): Point2 => [
    V_START[0] + ux * t - uz * o,
    V_START[1] + uz * t + ux * o,
  ];
  return [at(t0, o0), at(t1, o0), at(t1, o1), at(t0, o1)];
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

let closedCount = 0;
const closedId = () => `closed-${(closedCount += 1)}`;

const floor = (name: string, categoryId: string, polygon: Point2[]): VenueZone => ({
  shape: 'floor',
  id: slug(name),
  name,
  categoryId,
  polygon,
});

/** `[tên, hạng vé, từ góc, tới góc]` — `null` là khu không mở bán. */
type Arc = [name: string | null, categoryId: string | null, fromDeg: number, toDeg: number];

function stands(
  tier: string,
  arcs: Arc[],
  { west = false, rows }: { west?: boolean; rows?: [number, number] } = {},
): StandZone[] {
  return arcs.map(([name, categoryId, from, to]) => ({
    shape: 'stand',
    tier,
    id: name ? slug(name) : closedId(),
    name: name ?? 'Không mở bán',
    categoryId,
    // Khán đài tây là ảnh gương của khán đài đông qua trục dọc sân: góc φ thành 180° − φ.
    fromDeg: west ? 180 - to : from,
    toDeg: west ? 180 - from : to,
    rows,
  }));
}

/** Đầu nam chia 7 cột đều nhau, đánh số từ tây sang đông như trên sơ đồ. */
function southRow(names: Array<[string | null, string | null]>, rows: [number, number]) {
  const span = (124 - 56) / names.length;
  return stands(
    'lower',
    names.map(([name, categoryId], column): Arc => [
      name,
      categoryId,
      124 - span * (column + 1),
      124 - span * column,
    ]),
    { rows },
  );
}

const STANDING_WEST: Point2[] = [
  [-46, 40],
  [-34, 40],
  [-30, 48],
  [-17, 48],
  [-17, 74],
  [-30, 74],
  [-46, 60],
];

const zones: VenueZone[] = [
  // ── Dưới sân ───────────────────────────────────────────────────────────
  floor('Ultimate 1', 'ultimate', rect(-12, -3, -59, -46)),
  floor('Ultimate 2', 'ultimate', rect(3, 12, -59, -46)),

  floor('Diamond 1', 'diamond', alongV(4, 17, 2.5, 11)),
  floor('Diamond 2', 'diamond', alongV(18, 31, 2.5, 11)),
  floor('Diamond 3', 'diamond', alongV(32, 45, 2.5, 11)),
  floor('Diamond 4', 'diamond', mirror(alongV(4, 17, 2.5, 11))),
  floor('Diamond 5', 'diamond', mirror(alongV(18, 31, 2.5, 11))),
  floor('Diamond 6', 'diamond', mirror(alongV(32, 45, 2.5, 11))),
  floor('Diamond 7', 'diamond', rect(-23, -9, -12, 7)),
  floor('Diamond 8', 'diamond', rect(-7, 7, -8, 7)),
  floor('Diamond 9', 'diamond', rect(9, 23, -12, 7)),

  floor('Gold 1', 'gold', rect(-46, -35, -58, -47)),
  floor('Gold 2', 'gold', rect(-46, -29, -45, -34)),
  floor('Gold 3', 'gold', rect(29, 46, -45, -34)),
  floor('Gold 4', 'gold', rect(35, 46, -58, -47)),
  floor('Gold 5', 'gold', rect(-46, -37, -30, -6)),
  floor('Gold 6', 'gold', rect(-35, -26, -30, -6)),
  floor('Gold 7', 'gold', rect(26, 35, -30, -6)),
  floor('Gold 8', 'gold', rect(37, 46, -30, -6)),

  floor('Premium 1', 'premium', rect(-46, -36, 12, 36)),
  floor('Premium 2', 'premium', rect(-34, -23, 12, 36)),
  floor('Premium 3', 'premium', rect(-21, -10, 12, 36)),
  floor('Premium 4', 'premium', rect(10, 21, 12, 36)),
  floor('Premium 5', 'premium', rect(23, 34, 12, 36)),
  floor('Premium 6', 'premium', rect(36, 46, 12, 36)),

  floor('Standing 1', 'standing', STANDING_WEST),
  floor('Standing 2', 'standing', mirror(STANDING_WEST)),

  // ── Khán đài tầng dưới ─────────────────────────────────────────────────
  // Sau lưng sân khấu: không bán.
  ...stands('lower', [
    [null, null, -102, -94],
    [null, null, -94, -86],
    [null, null, -86, -78],
  ]),
  ...stands('lower', [
    [null, null, -78, -70],
    [null, null, -70, -61],
    [null, null, -61, -52],
    ['CAT 4-2', 'cat4', -52, -45],
    ['Premium 10', 'premium', -45, -34],
    ['Premium 11', 'premium', -34, -27],
    ['Premium 12', 'premium', -27, -20],
    ['Premium 13', 'premium', -20, -8],
    ['Premium 14', 'premium', -8, 0],
    ['CAT 1-4', 'cat1', 0, 6],
    ['CAT 1-5', 'cat1', 6, 16],
    ['CAT 1-6', 'cat1', 16, 27],
    ['CAT 2-3', 'cat2', 27, 38],
    ['CAT 2-4', 'cat2', 38, 50],
    [null, null, 50, 56],
  ]),
  ...stands(
    'lower',
    [
      [null, null, -78, -70],
      [null, null, -70, -61],
      [null, null, -61, -52],
      ['CAT 4-1', 'cat4', -52, -45],
      ['Premium 7', 'premium', -45, -30],
      ['Premium 8', 'premium', -30, -15],
      ['Premium 9', 'premium', -15, 0],
      ['CAT 1-1', 'cat1', 0, 9],
      ['CAT 1-2', 'cat1', 9, 18],
      ['CAT 1-3', 'cat1', 18, 27],
      ['CAT 2-1', 'cat2', 27, 38],
      ['CAT 2-2', 'cat2', 38, 50],
      [null, null, 50, 56],
    ],
    { west: true },
  ),

  // Đầu nam, đối diện sân khấu: hàng trước và hàng sau là hai hạng vé khác nhau.
  ...southRow(
    [
      ['CAT 5-1', 'cat5'],
      ['CAT 5-2', 'cat5'],
      [null, null],
      [null, null],
      [null, null],
      ['CAT 5-6', 'cat5'],
      ['CAT 5-7', 'cat5'],
    ],
    [0, 0.5],
  ),
  ...southRow(
    [
      ['CAT 3-9', 'cat3'],
      ['CAT 3-10', 'cat3'],
      ['CAT 5-3', 'cat5'],
      ['CAT 5-4', 'cat5'],
      ['CAT 5-5', 'cat5'],
      ['CAT 3-11', 'cat3'],
      ['CAT 3-12', 'cat3'],
    ],
    [0.5, 1],
  ),

  // ── Khán đài tầng trên (chỉ có ở hai cánh đông – tây) ───────────────────
  ...stands('upper', [
    [null, null, -64, -56],
    [null, null, -56, -48],
    [null, null, -48, -41],
    ['CAT 2-8', 'cat2', -40, -30],
    ['CAT 2-9', 'cat2', -30, -20],
    ['CAT 2-10', 'cat2', -20, -10],
    ['CAT 3-5', 'cat3', -8, 2],
    ['CAT 3-6', 'cat3', 2, 12],
    ['CAT 3-7', 'cat3', 12, 22],
    ['CAT 3-8', 'cat3', 22, 32],
  ]),
  ...stands(
    'upper',
    [
      [null, null, -64, -56],
      [null, null, -56, -48],
      [null, null, -48, -41],
      ['CAT 2-5', 'cat2', -40, -30],
      ['CAT 2-6', 'cat2', -30, -20],
      ['CAT 2-7', 'cat2', -20, -10],
      ['CAT 3-1', 'cat3', -8, 2],
      ['CAT 3-2', 'cat3', 2, 12],
      ['CAT 3-3', 'cat3', 12, 22],
      ['CAT 3-4', 'cat3', 22, 32],
    ],
    { west: true },
  ),
];

export const bigbangMyDinh: VenueEvent3D = {
  // Trùng slug của sự kiện trong catalog: trang sự kiện và màn chọn vé tìm mô hình theo slug.
  id: 'bigbang-my-dinh',
  title: 'BIGBANG 2026–2027 WORLD TOUR · XX : COSMOS',
  subtitle: 'Hà Nội · 24–25/10/2026 · 19:30',
  venueName: 'Sân vận động Quốc gia Mỹ Đình',
  kind: 'outdoor-stadium',

  bowl: { halfWidth: 54, halfLength: 96, exponent: 3 },
  tiers: {
    lower: { offset: 4, depth: 22, frontY: 2.5, backY: 12 },
    upper: { offset: 30, depth: 22, frontY: 15, backY: 29 },
    roof: { offset: 24, depth: 31, frontY: 37, backY: 40 },
  },
  canopies: [
    { tier: 'roof', fromDeg: -64, toDeg: 40 },
    { tier: 'roof', fromDeg: 140, toDeg: 244 },
  ],

  stage: {
    focus: [0, 5, -62],
    platforms: [
      { polygon: rect(-28, 28, -78, -62), height: 2.6 },
      { polygon: alongV(0, V_LENGTH, -1.5, 1.5), height: 1.8 },
      { polygon: mirror(alongV(0, V_LENGTH, -1.5, 1.5)), height: 1.8 },
      { polygon: rect(-1.6, 1.6, -62, -22), height: 1.8 },
      {
        polygon: [
          [0, -23],
          [6, -17],
          [0, -11],
          [-6, -17],
        ],
        height: 1.8,
      },
    ],
    screens: [
      { center: [0, 12, -77], size: [52, 17] },
      { center: [-36.5, 12.5, -74], size: [12, 17], yawDeg: 12 },
      { center: [36.5, 12.5, -74], size: [12, 17], yawDeg: -12 },
    ],
    rig: { center: [0, -70], size: [60, 18], height: 23 },
  },

  obstructions: [
    { id: 'foh', name: 'Tháp FOH', center: [0, 21], size: [13, 11], height: 7.5 },
    {
      id: 'delay-w',
      name: 'Tháp loa trễ phía tây',
      center: [-41, 3],
      size: [3.5, 3.5],
      height: 15,
    },
    {
      id: 'delay-e',
      name: 'Tháp loa trễ phía đông',
      center: [41, 3],
      size: [3.5, 3.5],
      height: 15,
    },
    { id: 'delay-s', name: 'Tháp loa trễ phía sau', center: [0, 42], size: [3.5, 3.5], height: 15 },
  ],

  // `zoneCode` là mã khu của địa điểm "my-dinh-concert" trong dữ liệu mẫu của catalog-service
  // (DemoData.java). Đổi mã ở một bên thì phải đổi cả bên kia — lệch là hạng vé đó chuyển xám.
  categories: [
    {
      id: 'ultimate',
      zoneCode: 'ULTIMATE',
      name: 'Ultimate VIP',
      color: '#f2e53a',
      priceVnd: 10_500_000,
      kind: 'STANDING',
      note: 'Đứng trong lòng catwalk chữ V, sát sân khấu chính.',
    },
    {
      id: 'diamond',
      zoneCode: 'DIAMOND',
      name: 'Diamond VIP',
      color: '#3fb54a',
      priceVnd: 9_800_000,
      kind: 'SEATED',
    },
    {
      id: 'gold',
      zoneCode: 'GOLD',
      name: 'Gold VIP',
      color: '#b48a2c',
      priceVnd: 8_500_000,
      kind: 'SEATED',
    },
    {
      id: 'premium',
      zoneCode: 'PREMIUM',
      name: 'Premium',
      color: '#3fc1c9',
      priceVnd: 7_500_000,
      kind: 'SEATED',
    },
    {
      id: 'cat1',
      zoneCode: 'CAT1',
      name: 'CAT 1',
      color: '#f58220',
      priceVnd: 6_500_000,
      kind: 'SEATED',
    },
    {
      id: 'cat2',
      zoneCode: 'CAT2',
      name: 'CAT 2',
      color: '#a6d96a',
      priceVnd: 5_500_000,
      kind: 'SEATED',
    },
    {
      id: 'standing',
      zoneCode: 'STANDING',
      name: 'Standing Zone',
      color: '#2f55b5',
      priceVnd: 4_500_000,
      kind: 'STANDING',
      note: 'Khu đứng cuối sân, không đánh số — đến sớm thì đứng gần hơn.',
    },
    {
      id: 'cat3',
      zoneCode: 'CAT3',
      name: 'CAT 3',
      color: '#ec1e8c',
      priceVnd: 3_500_000,
      kind: 'SEATED',
    },
    {
      id: 'cat4',
      zoneCode: 'CAT4',
      name: 'CAT 4',
      color: '#a98bc9',
      priceVnd: 2_000_000,
      kind: 'SEATED',
      note: 'Nằm ngang hông sân khấu.',
    },
    {
      id: 'cat5',
      zoneCode: 'CAT5',
      name: 'CAT 5 · Restricted View',
      color: '#e31b23',
      priceVnd: 1_000_000,
      kind: 'SEATED',
      note: 'Hạng vé tầm nhìn hạn chế theo sơ đồ của ban tổ chức.',
    },
  ],

  zones,
  overview: { target: [0, 0, 8], distance: 300, polarDeg: 50 },
};
