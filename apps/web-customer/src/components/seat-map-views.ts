import type { FloorPlan } from '@nexaticket/ts-sdk';

/**
 * Chọn cách hiển thị sơ đồ cho một sự kiện, CHỈ từ dữ liệu — không theo slug, tên sự kiện hay địa
 * điểm. Trang chi tiết sự kiện và màn chọn vé cùng đọc từ đây, nên một sự kiện mới do ban tổ chức
 * tạo đi đúng nhánh mà không cần sửa code.
 *
 * <h3>Bốn cách hiển thị</h3>
 *
 * - `image` (STATIC_IMAGE): ảnh sơ đồ ban tổ chức tải lên. Có thì luôn xem được, nhưng đứng SAU
 *   sơ đồ bấm được: ảnh không bấm chọn khu được, khách phải nhìn ảnh rồi tự dò trong danh sách.
 * - `2d` (INTERACTIVE_2D): sơ đồ SVG vẽ từ toạ độ khu.
 * - `3d` (INTERACTIVE_3D): mô hình dựng từ chính toạ độ đó (hoặc mô hình dựng tay).
 * - không cách nào (FALLBACK): chỉ bảng giá, kèm một dòng nói rõ là chưa có sơ đồ vị trí.
 *
 * <h3>Vì sao phải nhận ra "bố cục tự xếp"</h3>
 *
 * Khu nào ban tổ chức chưa đặt vị trí thì backend vẫn trả toạ độ: nó xếp các khu ấy thành MỘT CỘT
 * ngay dưới sân khấu (`FloorPlan.of` ở catalog-service). Toạ độ đó chỉ để màn quản trị có chỗ đặt
 * khu, không phải hình khán phòng. Dựng 3D từ nó cho ra một dải dài 30 khu chồng lên nhau, rồi
 * trình bày như "góc nhìn từ chỗ ngồi" — tức là một mô hình giả định đội lốt sơ đồ thật.
 *
 * API công khai không có cờ "tự xếp", nên ở đây nhận ra nó theo đúng quy luật backend dùng để xếp:
 * khung lưới không xoay, tâm ngang trùng tâm sân khấu, khu đầu cách mép sau sân khấu 2,5 đơn vị và
 * mỗi khu sau cách mép dưới khu trước đúng một khoảng cố định. Một khu ban tổ chức tự đặt gần như
 * không bao giờ trùng khít chuỗi số đó.
 */

export type SeatMapView = 'image' | '2d' | '3d';

/** Mức tin cậy của toạ độ khu. */
export type PlanGeometry =
  /** Mọi khu có toạ độ do người dựng sơ đồ đặt. */
  | 'placed'
  /** Một phần do backend tự xếp. Vẽ được 2D (có chú thích), không đủ để dựng 3D. */
  | 'partial'
  /** Toàn bộ do backend tự xếp — không có thông tin vị trí thật nào. */
  | 'auto'
  /** Không có khu nào vẽ được. */
  | 'none';

// Hằng số của bố cục tự động trong catalog-service (`FloorPlan.AUTO_ZONE_GAP`, `ZoneLayout.ROW_PITCH`
// và nửa bước hàng mà đường bao chừa ra quanh hàng ghế). Đổi bên đó thì phải đổi ở đây — có test
// dựng lại đúng dữ liệu một sơ đồ tự xếp thật để bắt chỗ lệch.
const AUTO_ZONE_GAP = 2.5;
const OUTLINE_MARGIN = 0.7;
const EPS = 1e-3;

type PlanZone = FloorPlan['zones'][number];

const maxY = (zone: PlanZone) => Math.max(...zone.outline.map((point) => point.y));

function stackCandidate(zone: PlanZone, stageX: number): boolean {
  const layout = zone.layout;
  return (
    zone.layoutShape === 'GRID' &&
    layout !== null &&
    layout !== undefined &&
    Math.abs((layout.rotationDeg ?? 0) % 360) < EPS &&
    Math.abs(layout.originX - stageX) < EPS &&
    zone.outline.length >= 3
  );
}

/** Mã các khu do backend tự xếp (không do người đặt). */
export function autoPlacedZones(plan: Pick<FloorPlan, 'stage' | 'zones'>): Set<string> {
  const stage = plan.stage;
  const candidates = plan.zones.filter((zone) => stackCandidate(zone, stage.x));
  if (candidates.length === 0) return new Set();

  // Backend bắt đầu xếp dưới phần đã chiếm: mép sau sân khấu, hoặc mép dưới của khu đã đặt tay.
  const placed = plan.zones.filter(
    (zone) => !candidates.includes(zone) && zone.outline.length >= 3,
  );
  let cursor = Math.max(stage.y + stage.height / 2, ...placed.map(maxY)) + AUTO_ZONE_GAP;

  const auto = new Set<string>();
  // Thứ tự API = thứ tự backend xếp (sortOrder rồi zoneCode).
  for (const zone of candidates) {
    if (Math.abs(zone.layout!.originY - cursor) < EPS) {
      auto.add(zone.zoneCode);
      cursor = maxY(zone) - OUTLINE_MARGIN + AUTO_ZONE_GAP;
    }
  }
  return auto;
}

export function planGeometry(
  plan: Pick<FloorPlan, 'stage' | 'zones'> | null | undefined,
): PlanGeometry {
  const drawable = plan?.zones.filter((zone) => zone.outline.length >= 3) ?? [];
  if (!plan || drawable.length === 0) return 'none';
  const auto = autoPlacedZones(plan);
  if (auto.size === 0) return 'placed';
  return drawable.every((zone) => auto.has(zone.zoneCode)) ? 'auto' : 'partial';
}

export interface SeatMapViewsInput {
  seatMapImageUrl?: string | null;
  floorPlan?: Pick<FloorPlan, 'stage' | 'zones'> | null;
  /** Sự kiện có mô hình dựng tay (hình sân thật, không phải mặt bằng). */
  handBuilt?: boolean;
  /**
   * Mô hình dựng tay đo thẳng trên ảnh sơ đồ (`imagePlan`): ảnh tĩnh bấm chọn khu được, nên nó
   * là cách xem mặc định — đúng tấm sơ đồ khách đã thấy ở mọi kênh bán của chương trình.
   */
  imageInteractive?: boolean;
}

export interface SeatMapViews {
  views: SeatMapView[];
  geometry: PlanGeometry;
  /** Sơ đồ 2D vẽ từ dữ liệu cấu hình (không phải bản vẽ thật) — phải chú thích "minh hoạ". */
  illustrative: boolean;
}

/**
 * Những cách xem có dữ liệu thật để hiển thị, theo thứ tự ưu tiên (phần tử đầu là mặc định).
 *
 * - Toàn vé đứng: hình 2D/3D tự sinh chỉ là các hộp tự xếp ("Cự ly 42 km" thành một khu trước sân
 *   khấu), không phải vị trí — không vẽ.
 * - Bố cục tự xếp toàn phần: không vẽ 2D, không dựng 3D.
 * - Tự xếp một phần: 2D vẫn có ích (các khu đã đặt đúng chỗ), 3D thì không — một mô hình nửa thật
 *   nửa giả trình bày như góc nhìn từ ghế là nói sai.
 */
export function resolveSeatMapViews({
  seatMapImageUrl,
  floorPlan,
  handBuilt = false,
  imageInteractive = false,
}: SeatMapViewsInput): SeatMapViews {
  const geometry = planGeometry(floorPlan);
  const views: SeatMapView[] = [];
  // Ảnh luôn xếp cuối: sơ đồ bấm được (2D) là mặc định khi có.
  const withImage = () => (seatMapImageUrl ? [...views, 'image' as const] : views);

  if (handBuilt) {
    if (imageInteractive && seatMapImageUrl) {
      return { views: ['image', '2d', '3d'], geometry, illustrative: false };
    }
    views.push('2d', '3d');
    return { views: withImage(), geometry, illustrative: false };
  }

  const zones = floorPlan?.zones ?? [];
  const standingOnly = zones.length > 0 && zones.every((zone) => zone.kind === 'STANDING');
  const usable = !standingOnly && (geometry === 'placed' || geometry === 'partial');
  if (usable) views.push('2d');
  if (!standingOnly && geometry === 'placed') views.push('3d');
  return { views: withImage(), geometry, illustrative: true };
}

/** Nhãn nút chuyển cách xem — dùng đúng ba tên khách thấy ở mọi nơi. */
export const SEAT_MAP_VIEW_LABEL: Record<SeatMapView, string> = {
  image: 'Sơ đồ tĩnh',
  '2d': 'Sơ đồ 2D',
  '3d': 'Góc nhìn 3D',
};
