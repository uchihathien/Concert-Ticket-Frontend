/**
 * Mô tả một khán phòng 3D bằng DỮ LIỆU, không bằng code dựng hình.
 *
 * Thêm một sự kiện mới là thêm một tệp trong `events/` — cảnh 3D, thẻ thông tin và thanh chọn khu
 * đều đọc từ cấu trúc này. Toạ độ tính bằng mét: X sang phải (đông), Y lên trên, Z về phía khán
 * giả (nam); sân khấu nằm ở phía Z âm.
 */

export type Vec3 = [number, number, number];

/** Một điểm trên mặt sân: `[x, z]`. */
export type Point2 = [number, number];

/**
 * Đường viền lòng chảo, dạng siêu elip: `|x/a|^n + |z/b|^n = 1`.
 *
 * `n = 2` là elip thường; `n` lớn hơn thì bốn góc vuông dần — sân có đường chạy điền kinh như Mỹ
 * Đình gần với `n = 3` hơn là một elip.
 */
export interface BowlShape {
  halfWidth: number;
  halfLength: number;
  exponent: number;
}

/** Một tầng khán đài chạy quanh lòng chảo: cách mép sân bao xa, sâu bao nhiêu, dốc từ đâu tới đâu. */
export interface StandTier {
  offset: number;
  depth: number;
  frontY: number;
  backY: number;
}

export interface TicketCategory {
  id: string;
  name: string;
  color: string;
  priceVnd: number;
  kind: 'SEATED' | 'STANDING';
  /** Ghi chú chung của hạng vé, ví dụ "tầm nhìn hạn chế". */
  note?: string;
  /**
   * Mã khu trong tồn kho bán hạng vé này — chỉ mô hình dựng tay mới cần (xem `binding.ts`). Mô
   * hình dựng từ mặt bằng thì mã khu của mô hình đã chính là mã khu tồn kho.
   */
  zoneCode?: string;
}

interface ZoneBase {
  id: string;
  name: string;
  /** `null` là khu không mở bán: vẫn vẽ (màu xám) để khán phòng không thủng lỗ, nhưng không bấm được. */
  categoryId: string | null;
  note?: string;
  /** Đặt tay góc nhìn khi cách tính tự động không hợp — bình thường để trống. */
  camera?: CameraPose;
}

/**
 * Khu tả bằng một đa giác trên mặt bằng.
 *
 * Không có `slope` thì nằm phẳng sát mặt sân. Có `slope` thì mặt khu là MỘT mặt phẳng nghiêng: cao
 * độ tại điểm `p` bằng `perMeter × ((p − from) · dir)`. Chỉ cho phép mặt phẳng — không bậc, không
 * cong — vì khi đó lưới tam giác của khu trùng khít với công thức ở mọi điểm, và không một khán
 * giả nào bị đặt chìm dưới sàn hay lơ lửng trên nó.
 */
export interface FloorZone extends ZoneBase {
  shape: 'floor';
  polygon: Point2[];
  slope?: { from: Point2; dir: Point2; perMeter: number };
}

/**
 * Khu trên khán đài: một cung của một tầng.
 *
 * Góc đo theo độ quanh tâm sân, 0° là chính đông, 90° là chính nam (đối diện sân khấu).
 * `rows` cắt tầng theo chiều sâu — `[0, 0.5]` là nửa hàng ghế phía trước.
 */
export interface StandZone extends ZoneBase {
  shape: 'stand';
  tier: string;
  fromDeg: number;
  toDeg: number;
  rows?: [number, number];
}

export type VenueZone = FloorZone | StandZone;

export interface CameraPose {
  position: Vec3;
  lookAt: Vec3;
}

export interface StagePlatform {
  polygon: Point2[];
  height: number;
  color?: string;
}

export interface StageScreen {
  center: Vec3;
  size: [number, number];
  yawDeg?: number;
}

export interface StageConfig {
  /** Điểm mọi chỗ ngồi mặc định nhìn về, và là mốc đo khoảng cách. */
  focus: Vec3;
  platforms: StagePlatform[];
  screens: StageScreen[];
  /** Khung mái sân khấu: tâm, kích thước mặt bằng, chiều cao. */
  rig?: { center: Point2; size: [number, number]; height: number };
  /**
   * Nhãn sân khấu trên sơ đồ 2D. Mặc định "SÂN KHẤU" ở tâm bục đầu tiên — sân khấu chữ T thì tâm
   * đó rơi ra mép thanh ngang, nên mô hình đặt tay vị trí và cỡ chữ.
   */
  label?: { text?: string; at?: Point2; size?: number };
}

/** Vật che tầm nhìn giữa sân: tháp FOH, tháp loa trễ. */
export interface Obstruction {
  id: string;
  name: string;
  center: Point2;
  size: [number, number];
  height: number;
}

export interface VenueEvent3D {
  id: string;
  title: string;
  subtitle: string;
  venueName: string;
  kind: 'indoor-arena' | 'outdoor-stadium' | 'livehouse-theater';
  bowl: BowlShape;
  tiers: Record<string, StandTier>;
  /** Mái che khán đài — vẽ trong mờ để không che khu bên dưới khi nhìn toàn cảnh. */
  canopies?: Array<{ tier: string; fromDeg: number; toDeg: number }>;
  stage: StageConfig;
  obstructions: Obstruction[];
  categories: TicketCategory[];
  zones: VenueZone[];
  /**
   * Góc toàn cảnh: nhìn vào đâu, từ xa bao nhiêu, cao bao nhiêu độ so với phương thẳng đứng.
   * `frame` (tuỳ chọn) là nửa bề ngang / nửa bề dài phải lọt khung khi canh toàn cảnh; bỏ trống thì
   * lấy lòng chảo. Cần cho rạp nhỏ có khán đài vòng rộng gấp mấy lần lòng chảo (rạp xiếc).
   */
  overview: {
    target: Vec3;
    distance: number;
    polarDeg: number;
    frame?: { halfWidth: number; halfLength: number };
  };
  /**
   * Mô hình đo thẳng trên ảnh sơ đồ ban tổ chức tải lên: cho biết cách đổi mét → điểm ảnh, để đặt
   * đúng các khu lên ảnh tĩnh và cho khách bấm chọn khu ngay trên ảnh. Chỉ khai khi ảnh trong
   * catalog chính là ảnh đã dùng để đo (cùng kích thước); bỏ trống thì ảnh tĩnh chỉ để xem.
   */
  imagePlan?: {
    width: number;
    height: number;
    /** Điểm ảnh ứng với gốc toạ độ (0, 0) của mô hình. */
    origin: [number, number];
    pxPerMeter: number;
  };
}

/** Những gì thẻ thông tin cần biết về một chỗ ngồi. */
export interface ViewInfo {
  distanceM: number;
  elevationM: number;
  /** 0° là chính diện sân khấu, 90° là ngang hông. */
  angleDeg: number;
  summary: string;
  /** Tên các vật chắn nằm trên đường nhìn thẳng tới sân khấu. */
  blockedBy: string[];
}
