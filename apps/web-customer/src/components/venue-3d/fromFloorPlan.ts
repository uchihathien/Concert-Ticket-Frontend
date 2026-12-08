/**
 * Dựng mô hình 3D từ MẶT BẰNG THẬT của một suất diễn.
 *
 * Mặt bằng công khai (`GET /v1/events/{slug}/floor-plan`) đã có đủ phần khó: đường bao từng khu,
 * vị trí và kích thước sân khấu. Chuyển nó thành `VenueEvent3D` thì mọi suất diễn có mặt bằng đều
 * xem được 3D mà không ai phải dựng tay — và mã khu trong mô hình chính là `zoneCode` của tồn kho,
 * nên màn chọn vé nối thẳng lựa chọn của nó vào khung 3D, không cần bảng tra nào ở giữa.
 *
 * <h3>Hai thứ mặt bằng KHÔNG có, và cách bù</h3>
 *
 * **Mét.** Đơn vị của mặt bằng là "khoảng cách giữa hai ghế". Quy đổi theo `UNIT_M` — một ước
 * lượng, nên mọi khoảng cách hiển thị đều kèm chữ "khoảng".
 *
 * **Độ cao.** Mặt bằng là hình chiếu từ trên xuống. Để phẳng hết thì người ngồi cuối một khán đài
 * 20 hàng chỉ thấy gáy người ngồi trước — sai với mọi khán đài có thật. Nên khu NGỒI được cho dốc
 * lên đều theo độ lùi khỏi sân khấu, bắt đầu từ hàng ghế ngồi gần nhất; khu ĐỨNG nằm phẳng. Đây
 * là giả định và giao diện nói rõ điều đó.
 */

import type { FloorPlan } from '@nexaticket/ts-sdk';
import { polygonCentroid } from './geometry';
import type { FloorZone, Point2, StageConfig, TicketCategory, VenueEvent3D } from './types';

/** Một đơn vị mặt bằng ≈ 0,8 m: ghế rộng nửa mét cộng lối đi, tính trung bình cả hai chiều. */
const UNIT_M = 0.8;
/** Độ dốc khán đài: lùi 1 m thì lên 0,35 m — cỡ một khán đài sân vận động thông thường. */
const SLOPE = 0.35;
/** Điểm cao nhất không vượt quá ngần này; khán phòng quá sâu thì dốc thoải lại cho vừa. */
const MAX_RISE = 20;

/** Đắt nhất dùng màu đầu tiên. Cùng bảng màu với sơ đồ mẫu để hai chỗ không lệch tông. */
const PALETTE = [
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
];

/** Phần của một khu đang bán mà mô hình cần: giá để chia màu, loại vé để đặt tầm mắt. */
export interface ZonePricing {
  zoneCode: string;
  priceVnd: number;
  kind: 'SEATED' | 'STANDING';
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function venueFromFloorPlan(
  plan: FloorPlan,
  pricing: ZonePricing[],
  meta: { id: string; title: string },
): VenueEvent3D | null {
  const drawable = plan.zones.filter((zone) => zone.outline.length >= 3);
  if (drawable.length === 0) return null;

  // Dời gốc toạ độ về giữa mặt bằng: camera toàn cảnh quay quanh gốc, mà mặt bằng thường đặt gốc
  // ở sân khấu — để nguyên thì cả khán phòng lệch hẳn về một phía khung hình.
  const centerX = (plan.bounds.minX + plan.bounds.maxX) / 2;
  const centerY = (plan.bounds.minY + plan.bounds.maxY) / 2;
  const toPoint = (point: { x: number; y: number }): Point2 => [
    (point.x - centerX) * UNIT_M,
    (point.y - centerY) * UNIT_M,
  ];

  const stageCenter = toPoint(plan.stage);
  const stageWidth = plan.stage.width * UNIT_M;
  const stageDepth = plan.stage.height * UNIT_M;
  const polygons = drawable.map((zone) => zone.outline.map(toPoint));
  const centroids = polygons.map(polygonCentroid);

  // Sân khấu giữa khán phòng (nhà thi đấu, võ đài) hay ở một đầu (ca nhạc, kịch)? Có khán giả ở
  // cả phía sau lưng sân khấu thì là ở giữa — và khi đó không có "phía sau" nào để treo màn LED.
  const behind = centroids.filter(([, z]) => z < stageCenter[1] - stageDepth / 2).length;
  // Ngưỡng theo TỶ LỆ chứ không theo số khu tuyệt đối: nhà thi đấu bốn khán đài chỉ có đúng một
  // khán đài sau lưng, còn sân vận động trăm khu mà lọt một khu kỹ thuật sau sân khấu thì chưa đủ.
  const inTheRound = behind > 0 && behind >= drawable.length * 0.15;

  // Hướng "lùi xa sân khấu" của từng khu, và độ lùi của từng đỉnh theo hướng đó.
  const frontEdge: Point2 = [stageCenter[0], stageCenter[1] + stageDepth / 2];
  const origin = inTheRound ? stageCenter : frontEdge;
  const directions = centroids.map(([x, z]): Point2 => {
    if (!inTheRound) return [0, 1];
    const length = Math.hypot(x - origin[0], z - origin[1]) || 1;
    return [(x - origin[0]) / length, (z - origin[1]) / length];
  });
  const setbacks = polygons.map((polygon, index) =>
    polygon.map(
      ([x, z]) => (x - origin[0]) * directions[index]![0] + (z - origin[1]) * directions[index]![1],
    ),
  );

  // Dốc bắt đầu từ hàng ghế NGỒI gần sân khấu nhất và lên đều tới hàng xa nhất. Một hàm tuyến
  // tính chung cho mọi khu, nên hai khán đài nối tiếp nhau liền thành một mặt dốc chứ không gãy
  // bậc ở chỗ giáp ranh.
  const seated = drawable.map((zone) => zone.kind === 'SEATED');
  const seatedSetbacks = setbacks.filter((_, index) => seated[index]).flat();
  const start = seatedSetbacks.length > 0 ? Math.max(0, Math.min(...seatedSetbacks)) : 0;
  const run = seatedSetbacks.length > 0 ? Math.max(...seatedSetbacks) - start : 0;
  const perMeter = Math.min(SLOPE, MAX_RISE / Math.max(1, run));

  // Hạng vé = một mức giá của một loại vé. Giá là thứ chia hạng dưới mắt người mua (xem
  // `groupZonesByPrice`), còn ngồi/đứng quyết định tầm mắt đặt ở đâu.
  const priced = new Map(pricing.map((entry) => [entry.zoneCode, entry]));
  const categoryId = (entry: ZonePricing) => `${entry.kind}-${entry.priceVnd}`;
  const categories: TicketCategory[] = [
    ...new Map(
      drawable.flatMap((zone) => {
        const entry = priced.get(zone.zoneCode);
        return entry ? [[categoryId(entry), entry] as const] : [];
      }),
    ).values(),
  ]
    .sort((a, b) => b.priceVnd - a.priceVnd)
    .map((entry, index) => ({
      id: categoryId(entry),
      name: entry.kind === 'STANDING' ? 'Vé đứng' : 'Vé ngồi',
      color: PALETTE[index % PALETTE.length]!,
      priceVnd: entry.priceVnd,
      kind: entry.kind,
    }));

  const zones: FloorZone[] = drawable.map((zone, index) => {
    const entry = priced.get(zone.zoneCode);
    const direction = directions[index]!;
    return {
      shape: 'floor',
      id: zone.zoneCode,
      name: zone.name,
      // Khu có trên mặt bằng nhưng không có trong tồn kho của suất này: vẽ xám, không bấm được.
      categoryId: entry ? categoryId(entry) : null,
      polygon: polygons[index]!,
      slope: seated[index]
        ? {
            from: [origin[0] + direction[0] * start, origin[1] + direction[1] * start],
            dir: direction,
            perMeter,
          }
        : undefined,
    };
  });

  const halfWidth = ((plan.bounds.maxX - plan.bounds.minX) / 2) * UNIT_M + 4;
  const halfLength = ((plan.bounds.maxY - plan.bounds.minY) / 2) * UNIT_M + 4;

  return {
    id: meta.id,
    title: meta.title,
    subtitle: '',
    venueName: plan.venueName,
    kind: inTheRound ? 'indoor-arena' : 'outdoor-stadium',
    bowl: { halfWidth, halfLength, exponent: inTheRound ? 2.5 : 6 },
    tiers: {},
    stage: inTheRound
      ? centerStage(stageCenter, stageWidth, stageDepth, plan.stage.shape === 'CIRCLE')
      : endStage(stageCenter, stageWidth, stageDepth),
    obstructions: [],
    categories,
    zones,
    overview: {
      target: [0, 0, 0],
      distance: clamp(Math.max(halfWidth, halfLength) * 3.1, 60, 420),
      polarDeg: 50,
    },
  };
}

const box = ([x, z]: Point2, width: number, depth: number): Point2[] => [
  [x - width / 2, z - depth / 2],
  [x + width / 2, z - depth / 2],
  [x + width / 2, z + depth / 2],
  [x - width / 2, z + depth / 2],
];

/** Sân khấu ở một đầu: bục cao, màn LED phía sau, khung mái treo đèn. */
function endStage(center: Point2, width: number, depth: number): StageConfig {
  const height = clamp(width * 0.06, 1.2, 2.4);
  const screenHeight = clamp(width * 0.32, 4, 14);
  return {
    focus: [center[0], height + 2, center[1]],
    platforms: [{ polygon: box(center, width, depth), height }],
    screens: [
      {
        center: [center[0], height + 0.5 + screenHeight / 2, center[1] - depth / 2 - 0.3],
        size: [width * 0.92, screenHeight],
      },
    ],
    rig: { center, size: [width + 2, depth + 1.5], height: height + screenHeight + 2.5 },
  };
}

/** Sân khấu giữa khán phòng: một mặt sàn thấp, không màn hình, không khung mái. */
function centerStage(center: Point2, width: number, depth: number, round: boolean): StageConfig {
  const polygon: Point2[] = round
    ? Array.from({ length: 32 }, (_, step): Point2 => {
        const angle = (step / 32) * Math.PI * 2;
        return [
          center[0] + (Math.cos(angle) * width) / 2,
          center[1] + (Math.sin(angle) * width) / 2,
        ];
      })
    : box(center, width, depth);
  return {
    focus: [center[0], 1.5, center[1]],
    platforms: [{ polygon, height: 0.25, color: '#b98c56' }],
    screens: [],
  };
}
