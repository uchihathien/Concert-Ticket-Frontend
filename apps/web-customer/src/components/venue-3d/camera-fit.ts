import * as THREE from 'three';
import type { VenueEvent3D } from './types';

/**
 * Khoảng cách camera toàn cảnh để CẢ khán phòng nằm trong khung — tính theo FOV và tỷ lệ khung
 * thật, không phải một hệ số cố định.
 *
 * Bản cũ đặt camera ở `max(nửa rộng, nửa dài) × 3,1`. Con số đó chỉ đúng với khung ngang cỡ màn
 * máy tính: trên điện thoại (khung dọc, góc nhìn ngang hẹp hơn nhiều) hai cánh khán phòng bị cắt
 * mất, còn trên màn rất rộng thì mô hình co lại giữa một mảng đen.
 *
 * Cách làm: chiếu 8 đỉnh của khối bao khán phòng qua đúng camera sẽ dùng (cùng góc nghiêng, cùng
 * hướng, cùng FOV, cùng tỷ lệ khung) rồi tìm nhị phân khoảng cách nhỏ nhất mà mọi đỉnh còn nằm
 * trong `margin` của khung. Chạy lại mỗi khi khung đổi cỡ — vài chục phép chiếu, không đáng kể.
 */
export function fitOverviewDistance(
  venue: Pick<VenueEvent3D, 'bowl' | 'overview' | 'stage' | 'tiers' | 'zones'>,
  aspect: number,
  fovDeg: number,
  options: { azimuth?: number; polar?: number; margin?: number } = {},
): number {
  // Khối cần thấy trọn: với mô hình dựng từ mặt bằng (mọi khu là mặt sàn) thì là các khu cộng sân
  // khấu — mặt nền quanh chúng chỉ là nền, ôm cả nó thì khán phòng nhỏ co lại giữa một mảng đen.
  // Mô hình có khán đài vòng (dựng tay) thì khán đài chính là vành ngoài, nên lấy cả lòng chảo.
  const frame = venue.overview.frame ?? venue.bowl;
  let [minX, maxX, minZ, maxZ] = [
    -frame.halfWidth,
    frame.halfWidth,
    -frame.halfLength,
    frame.halfLength,
  ];
  if (venue.zones.length > 0 && venue.zones.every((zone) => zone.shape === 'floor')) {
    const points = [
      ...venue.zones.flatMap((zone) => (zone.shape === 'floor' ? zone.polygon : [])),
      ...venue.stage.platforms.flatMap((platform) => platform.polygon),
    ];
    const pad = 1.5;
    minX = Math.min(...points.map(([x]) => x)) - pad;
    maxX = Math.max(...points.map(([x]) => x)) + pad;
    minZ = Math.min(...points.map(([, z]) => z)) - pad;
    maxZ = Math.max(...points.map(([, z]) => z)) + pad;
  }
  const halfWidth = (maxX - minX) / 2;
  const halfLength = (maxZ - minZ) / 2;
  const height = Math.max(
    4,
    venue.stage.rig?.height ?? 0,
    ...venue.stage.screens.map((screen) => screen.center[1] + screen.size[1] / 2),
    ...Object.values(venue.tiers).map((tier) => tier.backY),
  );
  const [tx, ty, tz] = venue.overview.target;
  const polar = options.polar ?? (venue.overview.polarDeg * Math.PI) / 180;
  const azimuth = options.azimuth ?? 0;
  const margin = options.margin ?? 0.92;

  const corners: THREE.Vector3[] = [];
  for (const x of [minX, maxX])
    for (const y of [0, height])
      for (const z of [minZ, maxZ]) corners.push(new THREE.Vector3(x, y, z));

  const camera = new THREE.PerspectiveCamera(fovDeg, Math.max(0.1, aspect), 0.1, 1e5);
  const point = new THREE.Vector3();
  const fits = (distance: number) => {
    camera.position.set(
      tx + distance * Math.sin(polar) * Math.sin(azimuth),
      ty + distance * Math.cos(polar),
      tz + distance * Math.sin(polar) * Math.cos(azimuth),
    );
    camera.lookAt(tx, ty, tz);
    camera.updateMatrixWorld();
    return corners.every((corner) => {
      point.copy(corner).project(camera);
      // z > 1 là sau mặt phẳng xa / sau lưng camera — coi như không vừa.
      return Math.abs(point.x) <= margin && Math.abs(point.y) <= margin && point.z < 1;
    });
  };

  const extent = Math.hypot(halfWidth, halfLength, height);
  let low = extent * 0.5;
  let high = extent * 20;
  if (!fits(high)) return high;
  for (let step = 0; step < 32; step += 1) {
    const mid = (low + high) / 2;
    if (fits(mid)) high = mid;
    else low = mid;
  }
  return high;
}
