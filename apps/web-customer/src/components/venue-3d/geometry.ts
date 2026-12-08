/**
 * Hình học của khán phòng — toán thuần, KHÔNG nhập `three`.
 *
 * Tách khỏi phần dựng hình vì hai lý do. Thẻ thông tin (khoảng cách, góc nhìn, vật che) cần đúng
 * những con số này nhưng nằm ngoài khối 3D tải trễ — nhập `three` ở đây là kéo cả thư viện vào gói
 * đầu trang. Và toán thuần thì kiểm thử được mà không cần WebGL.
 */

import type {
  BowlShape,
  CameraPose,
  FloorZone,
  Point2,
  StandZone,
  TicketCategory,
  Vec3,
  VenueEvent3D,
  VenueZone,
  ViewInfo,
} from './types';

const EYE_SEATED = 1.25;
const EYE_STANDING = 1.68;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Bán kính lòng chảo theo góc nhìn từ tâm sân, có thể lùi ra ngoài `offset` mét. */
export function bowlRadius(bowl: BowlShape, deg: number, offset = 0): number {
  const a = bowl.halfWidth + offset;
  const b = bowl.halfLength + offset;
  const c = Math.abs(Math.cos(toRad(deg))) / a;
  const s = Math.abs(Math.sin(toRad(deg))) / b;
  return 1 / Math.pow(Math.pow(c, bowl.exponent) + Math.pow(s, bowl.exponent), 1 / bowl.exponent);
}

export function bowlPoint(bowl: BowlShape, deg: number, offset = 0): Point2 {
  const r = bowlRadius(bowl, deg, offset);
  return [r * Math.cos(toRad(deg)), r * Math.sin(toRad(deg))];
}

type Sector = Pick<StandZone, 'tier' | 'fromDeg' | 'toDeg' | 'rows'>;

/** Một điểm trên mặt dốc khán đài: `t = 0` là hàng đầu của khu, `t = 1` là hàng cuối. */
export function standSurface(venue: VenueEvent3D, sector: Sector, deg: number, t: number): Vec3 {
  const tier = venue.tiers[sector.tier];
  if (!tier) throw new Error(`Không có tầng khán đài "${sector.tier}" trong ${venue.id}`);
  const [f0, f1] = sector.rows ?? [0, 1];
  const f = f0 + (f1 - f0) * t;
  const [x, z] = bowlPoint(venue.bowl, deg, tier.offset + tier.depth * f);
  return [x, tier.frontY + (tier.backY - tier.frontY) * f, z];
}

/**
 * Lưới tam giác của một cung khán đài, dạng mảng toạ độ phẳng `[x, y, z, …]`.
 *
 * `gapDeg` bớt mỗi đầu cung một chút để giữa hai khu liền nhau có lối đi — không có nó thì cả
 * vòng khán đài dính thành một dải và không phân biệt được khu nào với khu nào.
 */
export function standTriangles(
  venue: VenueEvent3D,
  sector: Sector,
  { gapDeg = 0.35, baseY = 0 }: { gapDeg?: number; baseY?: number } = {},
): number[] {
  const from = Math.min(sector.fromDeg, sector.toDeg) + gapDeg;
  const to = Math.max(sector.fromDeg, sector.toDeg) - gapDeg;
  const steps = Math.max(2, Math.ceil((to - from) / 2));
  const out: number[] = [];

  const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
    out.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const drop = (p: Vec3): Vec3 => [p[0], baseY, p[2]];

  for (let i = 0; i < steps; i += 1) {
    const a0 = from + ((to - from) * i) / steps;
    const a1 = from + ((to - from) * (i + 1)) / steps;
    const in0 = standSurface(venue, sector, a0, 0);
    const out0 = standSurface(venue, sector, a0, 1);
    const in1 = standSurface(venue, sector, a1, 0);
    const out1 = standSurface(venue, sector, a1, 1);

    quad(in0, out0, out1, in1);
    quad(drop(in0), in0, in1, drop(in1));
    quad(drop(out0), drop(out1), out1, out0);
    if (i === 0) quad(drop(in0), drop(out0), out0, in0);
    if (i === steps - 1) quad(drop(in1), in1, out1, drop(out1));
  }
  return out;
}

export function polygonCentroid(polygon: Point2[]): Point2 {
  let area = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const [x0, z0] = polygon[i]!;
    const [x1, z1] = polygon[(i + 1) % polygon.length]!;
    const cross = x0 * z1 - x1 * z0;
    area += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  if (Math.abs(area) < 1e-9) return polygon[0] ?? [0, 0];
  return [cx / (3 * area), cz / (3 * area)];
}

export function pointInPolygon(x: number, z: number, polygon: Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, zi] = polygon[i]!;
    const [xj, zj] = polygon[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Cao độ mặt khu tại một điểm — 0 với khu phẳng. Xem ghi chú ở `FloorZone.slope`. */
export function floorY(zone: FloorZone, x: number, z: number): number {
  if (!zone.slope) return 0;
  const { from, dir, perMeter } = zone.slope;
  return Math.max(0, perMeter * ((x - from[0]) * dir[0] + (z - from[1]) * dir[1]));
}

/**
 * Một điểm chắc chắn nằm TRONG khu, gần giữa nhất có thể.
 *
 * Trọng tâm là đủ với khu lồi, nhưng khu hình cung của nhà thi đấu thì lõm — trọng tâm của một
 * cung dài rơi ra khoảng trống phía trong, và camera đặt ở đó là ngồi vào khu của người khác.
 */
function seatPoint(polygon: Point2[]): Point2 {
  const centroid = polygonCentroid(polygon);
  if (pointInPolygon(centroid[0], centroid[1], polygon)) return centroid;
  const half = Math.floor(polygon.length / 2);
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + half) % polygon.length]!;
    const middle: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (pointInPolygon(middle[0], middle[1], polygon)) return middle;
  }
  return centroid;
}

export function categoryOf(venue: VenueEvent3D, zone: VenueZone): TicketCategory | null {
  return venue.categories.find((category) => category.id === zone.categoryId) ?? null;
}

/**
 * Chỗ đặt mắt người xem của một khu: giữa khu, cao bằng tầm mắt người ngồi hoặc đứng.
 *
 * Tính từ hình học chứ không ghi tay cho từng khu — sân này có hơn 80 khu, và một toạ độ ghi tay
 * lệch khỏi khối khán đài sẽ cho ra một góc nhìn lơ lửng giữa không trung mà không ai soát nổi.
 */
export function zoneViewpoint(venue: VenueEvent3D, zone: VenueZone): CameraPose {
  if (zone.camera) return zone.camera;
  const eye = categoryOf(venue, zone)?.kind === 'STANDING' ? EYE_STANDING : EYE_SEATED;

  if (zone.shape === 'floor') {
    const [x, z] = seatPoint(zone.polygon);
    return { position: [x, floorY(zone, x, z) + eye, z], lookAt: venue.stage.focus };
  }
  const [x, y, z] = standSurface(venue, zone, (zone.fromDeg + zone.toDeg) / 2, 0.5);
  return { position: [x, y + eye, z], lookAt: venue.stage.focus };
}

/** Khoảng cách, độ cao, góc lệch và vật che — bằng số và bằng một câu đọc được. */
export function describeView(venue: VenueEvent3D, zone: VenueZone): ViewInfo {
  const { position, lookAt } = zoneViewpoint(venue, zone);
  const dx = position[0] - lookAt[0];
  const dz = position[2] - lookAt[2];
  const distanceM = Math.hypot(dx, dz);
  const angleDeg = (Math.atan2(Math.abs(dx), dz) * 180) / Math.PI;

  // Dò đường nhìn thẳng từ mắt tới sân khấu. Lấy mẫu dọc đoạn thẳng là đủ: vật che là vài khối
  // hộp cỡ chục mét, không cần phép giao tia–hộp chính xác tới từng centimet.
  const blockedBy: string[] = [];
  for (const tower of venue.obstructions) {
    for (let i = 2; i < 100; i += 1) {
      const t = i / 100;
      const px = position[0] + (lookAt[0] - position[0]) * t;
      const py = position[1] + (lookAt[1] - position[1]) * t;
      const pz = position[2] + (lookAt[2] - position[2]) * t;
      if (
        Math.abs(px - tower.center[0]) <= tower.size[0] / 2 &&
        Math.abs(pz - tower.center[1]) <= tower.size[1] / 2 &&
        py <= tower.height
      ) {
        blockedBy.push(tower.name);
        break;
      }
    }
  }

  const direction =
    angleDeg < 15
      ? 'Chính diện sân khấu'
      : angleDeg < 40
        ? `Hơi chéo, lệch khoảng ${Math.round(angleDeg)}°`
        : angleDeg < 75
          ? `Góc chéo rõ (${Math.round(angleDeg)}°), nhìn nghiêng màn hình LED`
          : 'Ngang hông sân khấu, gần như không thấy màn hình chính';
  const range =
    distanceM < 30
      ? 'rất gần, thấy rõ nghệ sĩ bằng mắt thường'
      : distanceM < 70
        ? 'tầm trung, vẫn thấy rõ dáng người trên sân khấu'
        : distanceM < 120
          ? 'xa, nên theo dõi qua màn hình LED'
          : 'rất xa, chủ yếu xem qua màn hình LED';

  return {
    distanceM,
    elevationM: position[1],
    angleDeg,
    summary: `${direction}; ${range}.`,
    blockedBy,
  };
}

/** Bộ sinh số giả ngẫu nhiên có hạt giống — đám đông phải giống hệt nhau giữa các lần dựng. */
function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Số ô nhớ cho mỗi người trong mảng trả về của `buildCrowd`. */
export const CROWD_STRIDE = 5;

/**
 * Rải khán giả lên mọi khu đang bán: `[x, yChân, z, chiềuCao, chỉSốKhu, …]`.
 *
 * Đây là thứ biến một mô hình sân trống thành câu trả lời cho "ngồi đây có thấy gì không": người
 * ngồi hàng trước là vật che thật sự ở các khu dưới sân phẳng. Chừa trống quanh điểm đặt mắt của
 * mỗi khu để camera không nằm lọt trong một người khác.
 */
export function buildCrowd(venue: VenueEvent3D, seed = 20261024): Float32Array {
  const random = mulberry32(seed);
  const people: number[] = [];

  venue.zones.forEach((zone, zoneIndex) => {
    const category = categoryOf(venue, zone);
    if (!category) return;
    const standing = category.kind === 'STANDING';
    const [eyeX, , eyeZ] = zoneViewpoint(venue, zone).position;
    const add = (x: number, y: number, z: number) => {
      if (Math.hypot(x - eyeX, z - eyeZ) < 1.3) return;
      const height = standing ? 1.52 + random() * 0.26 : 1.08 + random() * 0.14;
      people.push(x, y, z, height, zoneIndex);
    };

    if (zone.shape === 'floor') {
      const xs = zone.polygon.map((point) => point[0]);
      const zs = zone.polygon.map((point) => point[1]);
      const stepX = standing ? 0.85 : 1.0;
      const stepZ = standing ? 0.9 : 1.25;
      const jitter = standing ? 0.3 : 0.08;
      for (let z = Math.min(...zs) + 0.6; z < Math.max(...zs) - 0.3; z += stepZ) {
        for (let x = Math.min(...xs) + 0.6; x < Math.max(...xs) - 0.3; x += stepX) {
          const px = x + (random() - 0.5) * jitter * 2;
          const pz = z + (random() - 0.5) * jitter * 2;
          if (pointInPolygon(px, pz, zone.polygon)) add(px, floorY(zone, px, pz) + 0.1, pz);
        }
      }
      return;
    }

    const tier = venue.tiers[zone.tier]!;
    const [f0, f1] = zone.rows ?? [0, 1];
    const rowCount = Math.max(1, Math.floor((tier.depth * (f1 - f0)) / 1.7));
    const from = Math.min(zone.fromDeg, zone.toDeg) + 0.8;
    const to = Math.max(zone.fromDeg, zone.toDeg) - 0.8;
    for (let row = 0; row < rowCount; row += 1) {
      const t = (row + 0.5) / rowCount;
      const offset = tier.offset + tier.depth * (f0 + (f1 - f0) * t);
      let deg = from;
      while (deg < to) {
        const [x, y, z] = standSurface(venue, zone, deg, t);
        add(x, y, z);
        deg += (1.15 / bowlRadius(venue.bowl, deg, offset)) * (180 / Math.PI);
      }
    }
  });

  return Float32Array.from(people);
}
