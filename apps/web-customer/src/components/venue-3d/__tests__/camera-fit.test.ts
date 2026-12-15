import type { FloorPlan } from '@nexaticket/ts-sdk';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import arcPlaced from '../../__tests__/fixtures/floor-plan-arc-placed.json';
import { fitOverviewDistance } from '../camera-fit';
import { venueFromFloorPlan } from '../fromFloorPlan';

const plan = arcPlaced as unknown as FloorPlan;
const venue = venueFromFloorPlan(
  plan,
  plan.zones.map((zone, index) => ({
    zoneCode: zone.zoneCode,
    priceVnd: 1_000_000 * (index + 1),
    kind: zone.kind,
  })),
  { id: 'arc', title: 'Arc' },
)!;

/** Chiếu mọi đỉnh các khu và sân khấu qua đúng camera toàn cảnh; trả về toạ độ NDC lớn nhất. */
function extentOnScreen(distance: number, aspect: number) {
  const polar = (venue.overview.polarDeg * Math.PI) / 180;
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1e5);
  camera.position.set(0, distance * Math.cos(polar), distance * Math.sin(polar));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const points = [
    ...venue.zones.flatMap((zone) => (zone.shape === 'floor' ? zone.polygon : [])),
    ...venue.stage.platforms.flatMap((platform) => platform.polygon),
  ];
  let x = 0;
  let y = 0;
  for (const [px, pz] of points) {
    const p = new THREE.Vector3(px, 0, pz).project(camera);
    x = Math.max(x, Math.abs(p.x));
    y = Math.max(y, Math.abs(p.y));
  }
  return { x, y };
}

describe('fitOverviewDistance', () => {
  it('khung dọc (điện thoại) phải lùi camera xa hơn khung ngang — bản cũ dùng một hệ số cố định', () => {
    const phone = fitOverviewDistance(venue, 311 / 473, 45);
    const desktop = fitOverviewDistance(venue, 900 / 576, 45);
    expect(phone).toBeGreaterThan(desktop * 1.5);
  });

  it('ở khoảng vừa khung, mọi khu và sân khấu nằm trong khung và lấp gần hết chiều bị giới hạn', () => {
    for (const aspect of [311 / 473, 1, 900 / 576, 2.4]) {
      const extent = extentOnScreen(fitOverviewDistance(venue, aspect, 45), aspect);
      expect(extent.x).toBeLessThanOrEqual(0.92 + 1e-6);
      expect(extent.y).toBeLessThanOrEqual(0.92 + 1e-6);
      // Không lùi thừa: ít nhất một chiều chiếm quá nửa khung.
      expect(Math.max(extent.x, extent.y)).toBeGreaterThan(0.5);
    }
  });
});
