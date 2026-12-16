/**
 * HÀ ANH TUẤN EXCLUSIVE CONCERT "CIRCUS OF FRIENDS" — Rạp xiếc Phú Thọ, TP.HCM.
 *
 * Dựng lại từ sơ đồ chỗ của ban tổ chức: sân khấu ở giữa rạp, đầu tròn quay ra khán giả; khán
 * phòng là các vòng cung bao quanh, tầng trệt (HAT20, SOULMATE, COMPANION) và tầng lầu (BUDDY,
 * FRIEND, FELLOW). Toạ độ đo trên ảnh sơ đồ (tâm các vòng cung, khoảng 20 px ảnh = 1 m) rồi làm
 * tròn — đủ để so sánh các khu với nhau, không phải bản đo đạc của rạp.
 *
 * Mã khu là mã tồn kho của suất diễn. Sơ đồ của ban tổ chức chỉ ghi tên hạng vé, không ghi mã từng
 * khối, nên mã được gán theo quy ước đọc được từ chính các mã:
 * - `A`: tầng trệt vòng ngoài — A1/A2 là hai khối HAT20 lớn, A3/A4 là SOULMATE (trái/phải);
 * - `B0`/`B1`/`B2`: dãy trên — giữa/trái/phải (BUDDY, COMPANION, FRIEND tầm nhìn hạn chế);
 * - `C`, `D`: hai cánh dưới — số lẻ bên trái, số chẵn bên phải;
 * - `V1`–`V8`: tám khối HAT20 sát sân khấu (vòng trong), đánh số từ trái sang phải.
 */

import type { Point2, StandZone, TicketCategory, VenueEvent3D } from '../types';

/** Góc đo quanh tâm rạp: 0° bên phải, 90° chính diện sân khấu (xa sân khấu nhất), 180° bên trái. */
const stand = (
  zoneCode: string | null,
  tier: string,
  fromDeg: number,
  toDeg: number,
  rows?: [number, number],
  note?: string,
): StandZone => ({
  shape: 'stand',
  tier,
  id: zoneCode ? zoneCode.toLowerCase() : `closed-${tier}-${fromDeg}`,
  name: zoneCode ?? 'Không mở bán',
  categoryId: zoneCode ? zoneCode.toLowerCase() : null,
  fromDeg,
  toDeg,
  rows,
  note,
});

const RESTRICTED = 'Tầm nhìn hạn chế (Restricted view) theo sơ đồ của ban tổ chức.';

/** Bên phải là ảnh gương bên trái qua trục dọc sân khấu: góc φ thành 180° − φ. */
const mirror = (zone: StandZone, zoneCode: string | null): StandZone => ({
  ...stand(zoneCode, zone.tier, 180 - zone.toDeg, 180 - zone.fromDeg, zone.rows, zone.note),
});

const left: StandZone[] = [
  // ── Tầng trệt, vòng trong sát sân khấu ─────────────────────────────────
  stand('HAT20-V1', 'tret-trong', 172, 195),
  stand('HAT20-V2', 'tret-trong', 150, 172),
  stand('HAT20-V3', 'tret-trong', 126, 146),
  stand('HAT20-V4', 'tret-trong', 104, 126),
  // ── Tầng trệt, vòng ngoài ──────────────────────────────────────────────
  stand('HAT20-A1', 'tret-ngoai', 98, 146),
  stand('SOULMATE-A3', 'tret-ngoai', 148, 192),
  stand('COMPANION-C1', 'tret-ngoai', 194, 214),
  // ── Tầng lầu ───────────────────────────────────────────────────────────
  stand('BUDDY-B1', 'lau', 100, 128),
  stand('FRIEND-B1', 'lau', 130, 146, [0, 0.45], RESTRICTED),
  stand('COMPANION-B1', 'lau', 130, 146, [0.45, 1]),
  stand('FRIEND-C3-1', 'lau', 148, 172),
  stand('FELLOW-D1', 'lau', 174, 186, [0, 0.45], RESTRICTED),
  stand('FRIEND-C3-2', 'lau', 174, 186, [0.45, 1]),
  stand('FELLOW-C3', 'lau', 188, 212),
  stand(null, 'lau', 214, 226),
];

/** Mã khu bên phải tương ứng với từng khối bên trái, theo đúng thứ tự của `left`. */
const RIGHT_CODES: Array<string | null> = [
  'HAT20-V8',
  'HAT20-V7',
  'HAT20-V6',
  'HAT20-V5',
  'HAT20-A2',
  'SOULMATE-A4',
  'COMPANION-C2',
  'BUDDY-B2',
  'FRIEND-B2',
  'COMPANION-B2',
  'FRIEND-C4-1',
  'FELLOW-D2',
  'FRIEND-C4-2',
  'FELLOW-C4',
  null,
];

const centre: StandZone[] = [
  stand('HAT20-VIP', 'tret-ngoai', 84, 96, [0, 0.45]),
  stand('FRIEND-B0', 'lau', 82, 98, [0, 0.35], RESTRICTED),
  stand('BUDDY-B0', 'lau', 82, 98, [0.35, 1]),
  stand('COMPANION-B0', 'lau-ngoai', 76, 104),
];

const zones: StandZone[] = [
  ...left,
  ...left.map((zone, index) => mirror(zone, RIGHT_CODES[index] ?? null)),
  ...centre,
];

/** Màu và giá theo chú thích trên sơ đồ của ban tổ chức. Giá thật lấy từ tồn kho (`binding.ts`). */
const TIERS: Record<string, { color: string; priceVnd: number }> = {
  HAT20: { color: '#d7262e', priceVnd: 5_200_000 },
  SOULMATE: { color: '#f07c1f', priceVnd: 4_000_000 },
  BUDDY: { color: '#f5c21b', priceVnd: 3_000_000 },
  COMPANION: { color: '#7cb342', priceVnd: 2_500_000 },
  FRIEND: { color: '#29a8e0', priceVnd: 1_800_000 },
  FELLOW: { color: '#b8b8b8', priceVnd: 1_200_000 },
};

const categories: TicketCategory[] = zones.flatMap((zone): TicketCategory[] => {
  if (zone.categoryId === null) return [];
  const tierName = zone.name.split('-')[0]!;
  const tier = TIERS[tierName]!;
  return [
    {
      id: zone.categoryId,
      zoneCode: zone.name,
      name: zone.name,
      color: tier.color,
      priceVnd: tier.priceVnd,
      kind: 'SEATED',
      note: zone.note,
    },
  ];
});

/** Sân khấu: thân chữ nhật phía sau, đầu tròn nhô vào giữa vòng HAT20 trong (như sơ đồ gốc). */
const STAGE_HALF_WIDTH = 5.5;
const STAGE: Point2[] = [
  [-STAGE_HALF_WIDTH, -12],
  [STAGE_HALF_WIDTH, -12],
  [STAGE_HALF_WIDTH, 1],
  ...Array.from({ length: 11 }, (_, i): Point2 => {
    const a = ((i + 1) * Math.PI) / 12;
    return [STAGE_HALF_WIDTH * Math.cos(a), 1 + STAGE_HALF_WIDTH * Math.sin(a)];
  }),
  [-STAGE_HALF_WIDTH, 1],
];

export const haAnhTuanCircusOfFriends: VenueEvent3D = {
  // Trùng slug của sự kiện trong catalog: trang sự kiện và màn chọn vé tìm mô hình theo slug.
  id: 'ha-anh-tuan-circus-of-friends',
  title: 'HÀ ANH TUẤN EXCLUSIVE CONCERT "CIRCUS OF FRIENDS"',
  subtitle: 'TP.HCM · 17/12/2026 · 20:00',
  venueName: 'Rạp xiếc Phú Thọ',
  kind: 'indoor-arena',

  // Rạp tròn: các vòng khán đài đều quanh một tâm.
  bowl: { halfWidth: 7, halfLength: 7, exponent: 2 },
  tiers: {
    'tret-trong': { offset: 0.5, depth: 5, frontY: 0.4, backY: 1.8 },
    'tret-ngoai': { offset: 6, depth: 7, frontY: 2.2, backY: 4.8 },
    lau: { offset: 14, depth: 9.5, frontY: 6.5, backY: 10.5 },
    'lau-ngoai': { offset: 24, depth: 3, frontY: 11, backY: 12 },
  },

  stage: {
    focus: [0, 2, -1],
    platforms: [{ polygon: STAGE, height: 1.2 }],
    screens: [{ center: [0, 7, -12.5], size: [14, 7] }],
    rig: { center: [0, -4], size: [12, 17], height: 11 },
  },

  obstructions: [],
  categories,
  zones,
  // Lòng chảo chỉ 7 m còn vành lầu ngoài ra tới ~34 m: canh khung theo vành ngoài.
  overview: {
    target: [0, 2, 6],
    distance: 80,
    polarDeg: 45,
    frame: { halfWidth: 34, halfLength: 34 },
  },
};
