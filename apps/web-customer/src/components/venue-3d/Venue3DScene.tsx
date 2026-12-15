'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { fitOverviewDistance } from './camera-fit';
import {
  CROWD_STRIDE,
  bowlPoint,
  buildCrowd,
  categoryOf,
  floorY,
  pointInPolygon,
  polygonCentroid,
  standSurface,
  standTriangles,
  zoneViewpoint,
} from './geometry';
import type { FloorZone, Point2, VenueEvent3D } from './types';

/**
 * Cảnh 3D của một khán phòng.
 *
 * Tệp này (cùng `camera-fit.ts`, chỉ tệp này dùng) là nơi DUY NHẤT nhập `three`, và nó chỉ được tải qua `next/dynamic` với `ssr: false`
 * (xem `Venue3DViewer`). Hai việc đó đi cùng nhau: WebGL không tồn tại trên server, và nửa megabyte
 * thư viện 3D không nên nằm trong gói của những trang không ai mở khung nhìn này.
 *
 * <h3>Giải phóng GPU</h3>
 *
 * Khi `<Canvas>` gỡ khỏi trang, react-three-fiber tự huỷ renderer và ép mất ngữ cảnh WebGL. Phần
 * nó không biết là những lưới và texture dựng tay trong `useMemo` — mỗi khối bên dưới tự `dispose`
 * chúng trong hàm dọn của `useEffect`.
 */

const SKY = '#070913';
const CLOSED_COLOR = '#8d909b';
const OVERVIEW_FOV = 45;
const SEAT_FOV = 62;
/** Quay đầu tối đa sang mỗi bên, tính từ hướng sân khấu. Quá nữa là nhìn ra sau lưng — hết việc. */
const MAX_YAW = 2.0;
const MAX_PITCH = 0.9;
const BODY_HEIGHT = 1.38;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Đa giác trên mặt sân kéo lên thành khối, từ cao độ `y0` tới `y1`. */
function prism(polygon: Point2[], y0: number, y1: number): THREE.BufferGeometry {
  // Shape nằm trong mặt XY và được đùn theo +Z; quay −90° quanh X thì Z thành chiều cao, còn Y
  // thành −Z — nên điểm đưa vào phải là (x, −z) để ra đúng (x, z) của sân.
  const shape = new THREE.Shape(polygon.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, y0, 0);
  return geometry;
}

function fromTriangles(positions: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    // Trả ngữ cảnh thử lại ngay: trình duyệt giới hạn số ngữ cảnh WebGL sống cùng lúc.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

/**
 * Khối của một khu trên mặt bằng: mặt trên theo đúng `floorY` (phẳng hoặc nghiêng), bốn phía là
 * vách thả xuống mặt sân — khu có dốc trông như một khán đài đặc chứ không phải tấm ván lơ lửng.
 */
function terrace(zone: FloorZone): THREE.BufferGeometry {
  const top = ([x, z]: Point2): [number, number, number] => [x, floorY(zone, x, z) + 0.14, z];
  const contour = zone.polygon.map(([x, z]) => new THREE.Vector2(x, z));
  const positions: number[] = [];

  for (const face of THREE.ShapeUtils.triangulateShape(contour, [])) {
    for (const index of face) positions.push(...top(zone.polygon[index]!));
  }
  zone.polygon.forEach((a, index) => {
    const b = zone.polygon[(index + 1) % zone.polygon.length]!;
    positions.push(a[0], 0, a[1], b[0], 0, b[1], ...top(b));
    positions.push(a[0], 0, a[1], ...top(b), ...top(a));
  });
  return fromTriangles(positions);
}

export interface Venue3DSceneProps {
  venue: VenueEvent3D;
  selectedZoneId: string | null;
  /** Tăng lên một đơn vị để đưa góc nhìn về mặc định. */
  resetSignal: number;
  /**
   * Lệnh từ thanh điều khiển: phóng to/thu nhỏ, hoặc "vừa khung" (giữ hướng đang xoay, lùi camera
   * vừa đủ để thấy trọn khán phòng). `seq` tăng mỗi lần bấm để cùng một lệnh bấm hai lần vẫn chạy.
   */
  command?: { seq: number; kind: 'in' | 'out' | 'fit' } | null;
  /** `false` thì ngừng vẽ — khung ra khỏi màn hình hoặc tab bị ẩn. */
  active: boolean;
  onSelectZone?: (zoneId: string) => void;
  onHoverZone?: (zoneId: string | null) => void;
}

export default function Venue3DScene({
  venue,
  selectedZoneId,
  resetSignal,
  command = null,
  active,
  onSelectZone,
  onHoverZone,
}: Venue3DSceneProps) {
  // Hỏi một lần lúc dựng. Thiếu WebGL (máy ảo, trình duyệt tắt tăng tốc phần cứng) thì `<Canvas>`
  // ném lỗi và kéo cả trang vào màn lỗi chung — trong khi thứ hỏng chỉ là một khung minh hoạ.
  const [supported] = useState(hasWebGL);
  if (!supported) {
    return (
      <p style={{ margin: 0, padding: 32, color: '#b9c0dc', textAlign: 'center' }}>
        Trình duyệt này không bật WebGL nên không dựng được mô hình 3D.
      </p>
    );
  }

  return (
    <Canvas
      // Không ai nhìn thì chuyển sang `demand` chứ không `never`: vẫn vẽ lại khi dữ liệu đổi, chỉ
      // thôi vẽ 60 lần mỗi giây.
      frameloop={active ? 'always' : 'demand'}
      dpr={[1, 1.75]}
      camera={{ fov: OVERVIEW_FOV, near: 0.3, far: 1500, position: [0, 200, 260] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
    >
      <color attach="background" args={[SKY]} />

      {/* Đèn nền sáng hơn bản đầu một chút: khu tối màu (tím, xanh đậm) trên nền đêm trước đây gần
          như lẫn vào nhau. Đèn chiếu chéo thứ hai làm mặt dốc khán đài có khối. */}
      <ambientLight intensity={1} color="#a3aee0" />
      <directionalLight position={[80, 180, 140]} intensity={1.25} color="#dfe5ff" />
      <directionalLight position={[-120, 90, -60]} intensity={0.35} color="#8fb4ff" />

      <Ground venue={venue} />
      <Zones
        venue={venue}
        selectedZoneId={selectedZoneId}
        onSelectZone={onSelectZone}
        onHoverZone={onHoverZone}
      />
      <Canopies venue={venue} />
      <Stage venue={venue} />
      <Towers venue={venue} />
      <Crowd venue={venue} />
      <ZoneLabels venue={venue} hidden={selectedZoneId !== null} selectedZoneId={selectedZoneId} />
      <CameraRig
        venue={venue}
        selectedZoneId={selectedZoneId}
        resetSignal={resetSignal}
        command={command}
      />
    </Canvas>
  );
}

function Ground({ venue }: { venue: VenueEvent3D }) {
  const pitch = useMemo(() => {
    const outline: Point2[] = [];
    for (let deg = 0; deg < 360; deg += 4) outline.push(bowlPoint(venue.bowl, deg, 3.6));
    return prism(outline, -0.06, 0);
  }, [venue]);
  useEffect(() => () => pitch.dispose(), [pitch]);

  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.1}>
        <circleGeometry args={[1000, 48]} />
        <meshLambertMaterial color="#0a0c15" />
      </mesh>
      <mesh geometry={pitch}>
        <meshLambertMaterial color="#232838" />
      </mesh>
    </>
  );
}

function Zones({
  venue,
  selectedZoneId,
  onSelectZone,
  onHoverZone,
}: Pick<Venue3DSceneProps, 'venue' | 'selectedZoneId' | 'onSelectZone' | 'onHoverZone'>) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const items = useMemo(
    () =>
      venue.zones.map((zone) => ({
        zone,
        color: categoryOf(venue, zone)?.color ?? CLOSED_COLOR,
        geometry:
          zone.shape === 'floor' ? terrace(zone) : fromTriangles(standTriangles(venue, zone)),
      })),
    [venue],
  );
  useEffect(() => () => items.forEach((item) => item.geometry.dispose()), [items]);

  function hover(zoneId: string | null) {
    setHoveredId(zoneId);
    onHoverZone?.(zoneId);
  }

  return (
    <>
      {items.map(({ zone, color, geometry }) => {
        // Khu không bán không gắn sự kiện nào: react-three-fiber chỉ dò tia vào những lưới có
        // trình xử lý, nên chúng cũng không chắn cú bấm vào khu nằm phía sau.
        const sellable = zone.categoryId !== null;
        const glow = zone.id === selectedZoneId ? 0.6 : zone.id === hoveredId ? 0.4 : 0.14;
        return (
          <mesh
            key={zone.id}
            geometry={geometry}
            onClick={
              sellable
                ? (event: ThreeEvent<MouseEvent>) => {
                    event.stopPropagation();
                    // `delta` là quãng con trỏ đi được giữa lúc nhấn và lúc nhả. Kéo để xoay góc
                    // nhìn rồi nhả tay trên một khu không phải là chọn khu đó.
                    if (event.delta <= 6) onSelectZone?.(zone.id);
                  }
                : undefined
            }
            onPointerOver={
              sellable
                ? (event: ThreeEvent<PointerEvent>) => {
                    event.stopPropagation();
                    hover(zone.id);
                  }
                : undefined
            }
            onPointerOut={sellable ? () => hover(null) : undefined}
          >
            <meshLambertMaterial
              color={color}
              emissive={color}
              emissiveIntensity={sellable ? glow : 0.04}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </>
  );
}

function Canopies({ venue }: { venue: VenueEvent3D }) {
  const geometries = useMemo(
    () =>
      (venue.canopies ?? []).map((canopy) =>
        fromTriangles(
          standTriangles(venue, canopy, {
            gapDeg: 0,
            baseY: (venue.tiers[canopy.tier]?.frontY ?? 1) - 0.8,
          }),
        ),
      ),
    [venue],
  );
  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries]);

  return (
    <>
      {geometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry}>
          <meshLambertMaterial
            color="#c9d2ea"
            transparent
            opacity={0.16}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
}

/** Nội dung màn hình LED: một dải màu và vài vòng sáng — đủ để màn hình trông như đang chiếu. */
function createLedTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    gradient.addColorStop(0, '#ff2d87');
    gradient.addColorStop(0.5, '#7a2cff');
    gradient.addColorStop(1, '#18c8ff');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.lineWidth = 5;
    for (let ring = 0; ring < 7; ring += 1) {
      context.beginPath();
      context.arc(canvas.width / 2, canvas.height / 2, 18 + ring * 26, 0, Math.PI * 2);
      context.strokeStyle = `rgba(255, 255, 255, ${0.55 - ring * 0.07})`;
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const BEAM_COLORS = ['#ff4fa0', '#ffe36a', '#5ad1ff', '#b07bff'];

function Stage({ venue }: { venue: VenueEvent3D }) {
  const { platforms, screens, rig, focus } = venue.stage;

  const platformGeometries = useMemo(
    () => platforms.map((platform) => prism(platform.polygon, 0, platform.height)),
    [platforms],
  );
  const led = useMemo(() => createLedTexture(), []);
  const beam = useMemo(() => {
    // Đỉnh nón đặt ở gốc toạ độ để chùm sáng xoay quanh đúng điểm treo đèn.
    const geometry = new THREE.ConeGeometry(6, 78, 20, 1, true);
    geometry.translate(0, -39, 0);
    return geometry;
  }, []);
  useEffect(
    () => () => {
      platformGeometries.forEach((geometry) => geometry.dispose());
      led.dispose();
      beam.dispose();
    },
    [platformGeometries, led, beam],
  );

  const beams = useRef<Array<THREE.Group | null>>([]);
  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    beams.current.forEach((group, index) => {
      if (!group) return;
      // −2 rad quanh X hướng chùm sáng chếch lên và ra phía khán giả; phần sin là nhịp quét.
      group.rotation.x = -2 + Math.sin(time * 0.5 + index) * 0.28;
      group.rotation.z = Math.sin(time * 0.35 + index * 1.3) * 0.5;
    });
  });

  const beamCount = 8;
  const reach = venue.overview.distance;

  return (
    <>
      {platformGeometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry}>
          <meshLambertMaterial color={platforms[index]?.color ?? '#3a3f55'} />
        </mesh>
      ))}

      {screens.map((screen, index) => (
        <mesh key={index} position={screen.center} rotation-y={toRad(screen.yawDeg ?? 0)}>
          <planeGeometry args={screen.size} />
          {/* `fog={false}` và `toneMapped={false}`: màn LED tự phát sáng, không mờ đi theo khoảng
              cách như vật được chiếu sáng — đó chính là lý do người ngồi xa vẫn xem được. */}
          <meshBasicMaterial map={led} fog={false} toneMapped={false} />
        </mesh>
      ))}

      {rig ? (
        <>
          <mesh position={[rig.center[0], rig.height, rig.center[1]]}>
            <boxGeometry args={[rig.size[0], 1.6, rig.size[1]]} />
            <meshLambertMaterial color="#1a1d2a" />
          </mesh>
          {[-1, 1].flatMap((sx) =>
            [-1, 1].map((sz) => (
              <mesh
                key={`${sx}:${sz}`}
                position={[
                  rig.center[0] + (sx * rig.size[0]) / 2,
                  rig.height / 2,
                  rig.center[1] + (sz * rig.size[1]) / 2,
                ]}
              >
                <boxGeometry args={[1.6, rig.height, 1.6]} />
                <meshLambertMaterial color="#1a1d2a" />
              </mesh>
            )),
          )}
          {Array.from({ length: beamCount }, (_, index) => (
            <group
              key={index}
              ref={(group) => {
                beams.current[index] = group;
              }}
              position={[
                rig.center[0] - rig.size[0] / 2 + ((index + 0.5) * rig.size[0]) / beamCount,
                rig.height - 1,
                rig.center[1] + rig.size[1] / 2,
              ]}
              // Nón chùm sáng được dựng cho khung mái cao 23 m; khung thấp hơn thì chùm ngắn theo.
              scale={rig.height / 23}
            >
              <mesh geometry={beam}>
                <meshBasicMaterial
                  color={BEAM_COLORS[index % BEAM_COLORS.length]}
                  transparent
                  opacity={0.09}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                  fog={false}
                />
              </mesh>
            </group>
          ))}
        </>
      ) : null}

      {/* Cường độ theo BÌNH PHƯƠNG cỡ sân: đèn điểm yếu dần theo bình phương khoảng cách, nên giữ
          nguyên con số của sân vận động thì một nhà hát nhỏ cháy trắng. */}
      <pointLight
        position={[focus[0], Math.max(8, reach * 0.067), focus[2] + reach * 0.02]}
        color="#ff5aa8"
        intensity={0.1 * reach * reach}
        distance={reach * 0.8}
      />
      <pointLight
        position={[focus[0], Math.max(6, reach * 0.047), focus[2] + reach * 0.13]}
        color="#6fd0ff"
        intensity={0.055 * reach * reach}
        distance={reach * 0.67}
      />
    </>
  );
}

function Towers({ venue }: { venue: VenueEvent3D }) {
  return (
    <>
      {venue.obstructions.map((tower) => (
        <mesh key={tower.id} position={[tower.center[0], tower.height / 2, tower.center[1]]}>
          <boxGeometry args={[tower.size[0], tower.height, tower.size[1]]} />
          <meshLambertMaterial color="#12141d" />
        </mesh>
      ))}
    </>
  );
}

function Crowd({ venue }: { venue: VenueEvent3D }) {
  const crowd = useMemo(() => buildCrowd(venue), [venue]);
  const count = crowd.length / CROWD_STRIDE;
  const mesh = useRef<THREE.InstancedMesh>(null);

  // Lightstick: cứ ba người thì một người giơ một đốm sáng. Rẻ — một lần vẽ cho tất cả — mà là
  // thứ khiến khán đài tối trông có người.
  const sticks = useMemo(() => {
    const positions: number[] = [];
    for (let i = 0; i < count; i += 3) {
      const at = i * CROWD_STRIDE;
      positions.push(crowd[at]!, crowd[at + 1]! + crowd[at + 3]! + 0.3, crowd[at + 2]!);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return geometry;
  }, [crowd, count]);
  // Đốm tròn mờ viền. Không có texture thì mỗi điểm là một ô VUÔNG — nhìn từ xa không sao, nhưng
  // người ngồi ngay hàng trước sẽ giơ lên một viên gạch phát sáng.
  const glow = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const context = canvas.getContext('2d');
    if (context) {
      const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
      gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.7)');
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 32, 32);
    }
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(
    () => () => {
      sticks.dispose();
      glow.dispose();
    },
    [sticks, glow],
  );

  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const matrix = new THREE.Matrix4();
    const tint = new THREE.Color();
    const shadow = new THREE.Color('#131626');
    const zoneColors = venue.zones.map(
      (zone) => new THREE.Color(categoryOf(venue, zone)?.color ?? CLOSED_COLOR),
    );

    for (let i = 0; i < count; i += 1) {
      const at = i * CROWD_STRIDE;
      const height = crowd[at + 3]!;
      matrix.makeScale(1, height / BODY_HEIGHT, 1);
      matrix.setPosition(crowd[at]!, crowd[at + 1]! + height / 2, crowd[at + 2]!);
      target.setMatrixAt(i, matrix);
      // Pha một chút màu hạng vé vào bóng người: nhìn toàn cảnh vẫn đọc ra khu nào thuộc hạng
      // nào, đúng như trên sơ đồ, dù mặt khu đã bị đám đông phủ kín.
      tint.copy(shadow).lerp(zoneColors[crowd[at + 4]!] ?? shadow, 0.22 + ((i * 37) % 17) / 100);
      target.setColorAt(i, tint);
    }
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  }, [crowd, count, venue]);

  return (
    <>
      {/* `key` theo số người: InstancedMesh cấp bộ đệm một lần lúc tạo, đổi sân là phải tạo lại. */}
      <instancedMesh
        key={count}
        ref={mesh}
        args={[undefined, undefined, count]}
        frustumCulled={false}
      >
        <capsuleGeometry args={[0.24, 0.9, 2, 6]} />
        <meshLambertMaterial />
      </instancedMesh>
      <points geometry={sticks} frustumCulled={false}>
        <pointsMaterial
          color="#ffe36a"
          map={glow}
          size={0.34}
          sizeAttenuation
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </>
  );
}

/**
 * Điều khiển camera, hai chế độ.
 *
 * Toàn cảnh (chưa chọn khu): camera bay quanh tâm sân, kéo để xoay, Ctrl/⌘ + cuộn hoặc chụm hai
 * ngón để lại gần. Khoảng cách mặc định là khoảng VỪA KHUNG (`fitOverviewDistance`) — tính lại khi
 * khung đổi cỡ, nên điện thoại dọc, máy tính và toàn màn hình đều thấy trọn khán phòng.
 *
 * Tại chỗ (đã chọn khu): camera ĐỨNG YÊN ở vị trí đại diện của khu, kéo chỉ để quay đầu, phóng như
 * ống nhòm. Không cho đi lại là cố ý — câu hỏi khung nhìn này trả lời là "từ khu này thấy gì".
 *
 * Mọi chuyển động đi qua cùng một phép nội suy mũ, nên đổi khu, đổi chế độ hay kéo chuột đều mượt
 * như nhau và không phụ thuộc tốc độ khung hình.
 */
function CameraRig({
  venue,
  selectedZoneId,
  resetSignal,
  command,
}: Pick<Venue3DSceneProps, 'venue' | 'selectedZoneId' | 'resetSignal' | 'command'>) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const size = useThree((state) => state.size);
  const aspect = size.width / Math.max(1, size.height);

  const pose = useMemo(() => {
    const zone = venue.zones.find((candidate) => candidate.id === selectedZoneId);
    return zone ? zoneViewpoint(venue, zone) : null;
  }, [venue, selectedZoneId]);

  /** Khoảng cách vừa khung ở góc nhìn mặc định, cho đúng tỷ lệ khung hiện tại. */
  const home = useMemo(() => fitOverviewDistance(venue, aspect, OVERVIEW_FOV), [venue, aspect]);

  const control = useRef({
    yaw: 0,
    pitch: 0,
    fov: SEAT_FOV,
    azimuth: 0,
    polar: toRad(venue.overview.polarDeg),
    distance: home,
    home,
    started: false,
  });
  const scratch = useMemo(
    () => ({ goal: new THREE.Vector3(), goalLook: new THREE.Vector3(), look: new THREE.Vector3() }),
    [],
  );

  // Khung đổi cỡ: giữ nguyên mức phóng TƯƠNG ĐỐI khách đang dùng, chỉ đổi mốc vừa khung.
  useEffect(() => {
    const state = control.current;
    state.distance = (state.distance / state.home) * home;
    state.home = home;
  }, [home]);

  // Sương theo cỡ khán phòng: cùng một cảnh phải đúng cho cả sân vận động lẫn phòng trà.
  useEffect(() => {
    scene.fog = new THREE.Fog(SKY, home * 0.95, home * 2.8);
    return () => {
      scene.fog = null;
    };
  }, [scene, home]);

  useEffect(() => {
    const state = control.current;
    state.yaw = 0;
    state.pitch = 0;
    state.fov = SEAT_FOV;
    state.azimuth = 0;
    state.polar = toRad(venue.overview.polarDeg);
    state.distance = state.home;
  }, [venue, pose, resetSignal]);

  useEffect(() => {
    if (!command) return;
    const state = control.current;
    if (command.kind === 'fit') {
      if (pose) return;
      state.distance = fitOverviewDistance(venue, aspect, OVERVIEW_FOV, {
        azimuth: state.azimuth,
        polar: state.polar,
      });
      return;
    }
    const factor = command.kind === 'in' ? 1 / 1.25 : 1.25;
    if (pose) state.fov = clamp(state.fov * factor, 24, 75);
    else state.distance = clamp(state.distance * factor, state.home * 0.35, state.home * 1.6);
    // `aspect` cố ý không nằm trong deps: chỉ chạy khi có lệnh mới.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  useEffect(() => {
    const element = gl.domElement;
    const seated = pose !== null;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchFrom = 0;
    let lastX = 0;
    let lastY = 0;
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };

    const onDown = (event: PointerEvent) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      lastX = event.clientX;
      lastY = event.clientY;
      if (pointers.size === 2) pinchFrom = spread();
      element.setPointerCapture(event.pointerId);
      element.style.cursor = 'grabbing';
    };
    const onMove = (event: PointerEvent) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const state = control.current;
      if (pointers.size >= 2) {
        // Chụm hai ngón: phóng to/thu nhỏ theo tỷ lệ khoảng cách hai ngón.
        const now = spread();
        if (pinchFrom > 0 && now > 0) {
          const ratio = pinchFrom / now;
          if (seated) state.fov = clamp(state.fov * ratio, 24, 75);
          else state.distance = clamp(state.distance * ratio, state.home * 0.35, state.home * 1.6);
        }
        pinchFrom = now;
        return;
      }
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      if (seated) {
        // Kéo theo kiểu "nắm lấy khung cảnh": một điểm ảnh ứng với đúng phần góc nó chiếm trên
        // màn hình, nên phóng to rồi thì cùng một cú kéo xoay ít đi.
        const perPixel = toRad(state.fov) / Math.max(1, element.clientHeight);
        state.yaw = clamp(state.yaw + dx * perPixel, -MAX_YAW, MAX_YAW);
        state.pitch = clamp(state.pitch + dy * perPixel, -MAX_PITCH, MAX_PITCH);
      } else {
        state.azimuth -= dx * 0.005;
        // Chặn hai đầu: không lộn qua đỉnh, và không hạ xuống dưới mặt sân.
        state.polar = clamp(state.polar - dy * 0.004, 0.2, 1.38);
      }
    };
    const onUp = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinchFrom = 0;
      const rest = [...pointers.values()][0];
      if (rest) {
        lastX = rest.x;
        lastY = rest.y;
      }
      if (element.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      if (pointers.size === 0) element.style.cursor = 'grab';
    };
    const onWheel = (event: WheelEvent) => {
      // Lăn chuột thường là để cuộn trang. Chỉ phóng khi giữ Ctrl/⌘ hoặc chụm hai ngón trên
      // trackpad (trình duyệt gửi kèm ctrlKey) — như sơ đồ 2D.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const state = control.current;
      if (seated) state.fov = clamp(state.fov + event.deltaY * 0.03, 24, 75);
      else {
        state.distance = clamp(
          state.distance * Math.exp(event.deltaY * 0.001),
          state.home * 0.35,
          state.home * 1.6,
        );
      }
    };

    element.style.cursor = 'grab';
    // Cuộn trang dọc qua khung vẫn được; kéo ngang để xoay và chụm để phóng là của khung.
    element.style.touchAction = 'pan-y';
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('wheel', onWheel);
    };
  }, [gl, pose, venue]);

  useFrame(({ camera }, delta) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const state = control.current;
    const { goal, goalLook, look } = scratch;
    const [tx, ty, tz] = venue.overview.target;

    // Khung hình đầu tiên luôn đặt camera ở góc toàn cảnh, kể cả khi đã có khu được chọn sẵn: từ
    // đó nó bay vào khu, và người xem thấy khu mình nằm ở đâu trong sân trước khi ngồi vào.
    const seated = pose !== null && state.started;
    let fov = OVERVIEW_FOV;

    if (seated && pose) {
      const dx = pose.lookAt[0] - pose.position[0];
      const dy = pose.lookAt[1] - pose.position[1];
      const dz = pose.lookAt[2] - pose.position[2];
      const yaw = Math.atan2(dx, dz) + state.yaw;
      // Chặn góc ngẩng TUYỆT ĐỐI, không chỉ độ lệch: ghế tầng trên vốn đã nhìn chúi xuống, cộng
      // thêm độ lệch tối đa là nhìn xuyên qua sàn dưới chân.
      const pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)) + state.pitch, -1.05, 0.95);
      goal.set(pose.position[0], pose.position[1], pose.position[2]);
      goalLook.set(
        goal.x + Math.sin(yaw) * Math.cos(pitch) * 60,
        goal.y + Math.sin(pitch) * 60,
        goal.z + Math.cos(yaw) * Math.cos(pitch) * 60,
      );
      fov = state.fov;
    } else {
      goal.set(
        tx + state.distance * Math.sin(state.polar) * Math.sin(state.azimuth),
        ty + state.distance * Math.cos(state.polar),
        tz + state.distance * Math.sin(state.polar) * Math.cos(state.azimuth),
      );
      goalLook.set(tx, ty, tz);
    }

    // Mặt phẳng xa theo cỡ khán phòng: khán phòng lớn trên khung hẹp cần lùi camera xa hơn 1.500 m
    // mặc định thì vẫn không được cắt mất đầu bên kia.
    const far = Math.max(1500, state.home * 4);
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }

    // Trần 0,25 giây cho `delta`: đủ để tab vừa được mở lại không giật một phát tới đích, mà máy
    // yếu chỉ vẽ được vài khung mỗi giây vẫn bay tới nơi trong thời gian thật chứ không quay chậm.
    const ease = state.started ? 1 - Math.exp(-Math.min(delta, 0.25) * 2.6) : 1;
    camera.position.lerp(goal, ease);
    look.lerp(goalLook, ease);
    camera.lookAt(look);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov += (fov - camera.fov) * ease;
      camera.updateProjectionMatrix();
    }
    state.started = true;
  });

  return null;
}

/**
 * Tên khu nổi trên mô hình ở góc toàn cảnh, để khách nhận ra "khu A ở đâu" mà không phải rê chuột
 * từng khối. Mỗi nhãn là một sprite chữ (texture vẽ bằng canvas 2D), luôn quay mặt về camera và
 * không bị đám đông che (`depthTest: false`). Ẩn khi đang ngồi thử — lúc đó nhãn trôi lơ lửng giữa
 * tầm nhìn chỉ che sân khấu.
 */
function ZoneLabels({
  venue,
  hidden,
  selectedZoneId,
}: {
  venue: VenueEvent3D;
  hidden: boolean;
  selectedZoneId: string | null;
}) {
  const labels = useMemo(() => {
    const extent = Math.max(venue.bowl.halfWidth, venue.bowl.halfLength);
    // Cỡ chữ theo cỡ khán phòng, để ở góc toàn cảnh nhãn cao chừng 12–14 px dù sân lớn hay nhỏ.
    const worldHeight = clamp(extent * 0.07, 1.2, 9);
    // Nhìn nghiêng ~50° thì khoảng cách theo chiều sâu co lại còn ~0,64 trên màn hình, trong khi
    // sprite luôn cao đúng `worldHeight` — nên trên mặt sàn một nhãn phải "chiếm" sâu hơn hẳn chiều
    // cao chữ (cộng khoảng thở) thì trên màn hình hai nhãn mới không dính nhau.
    const depth = worldHeight * 2.4;
    const taken: Array<{ x0: number; x1: number; z0: number; z1: number }> = [];
    const free = (x: number, z: number, width: number) =>
      taken.every(
        (box) =>
          x + width / 2 < box.x0 ||
          x - width / 2 > box.x1 ||
          z + depth / 2 < box.z0 ||
          z - depth / 2 > box.z1,
      );

    return venue.zones.flatMap((zone) => {
      if (zone.categoryId === null) return [];
      const name = zone.name.length > 22 ? `${zone.name.slice(0, 21)}…` : zone.name;
      const { texture, aspect } = labelTexture(name);
      const width = worldHeight * aspect;

      let position: [number, number, number] | null = null;
      if (zone.shape === 'floor') {
        // Ứng viên: tâm hình học trước, rồi lưới điểm NẰM TRONG đa giác, gần tâm trước. Tâm của
        // một dải cung nằm ngoài dải và các dải lồng nhau có tâm gần trùng nhau — lấy thẳng tâm là
        // mọi nhãn chồng thành một cột (lỗi của bản đầu).
        const [cx, cz] = polygonCentroid(zone.polygon);
        const xs = zone.polygon.map(([x]) => x);
        const zs = zone.polygon.map(([, z]) => z);
        const [minX, maxX, minZ, maxZ] = [
          Math.min(...xs),
          Math.max(...xs),
          Math.min(...zs),
          Math.max(...zs),
        ];
        const candidates: Array<[number, number]> = [[cx, cz]];
        const steps = 12;
        for (let i = 0; i <= steps; i += 1)
          for (let j = 0; j <= steps; j += 1)
            candidates.push([
              minX + ((maxX - minX) * i) / steps,
              minZ + ((maxZ - minZ) * j) / steps,
            ]);
        candidates.sort(
          (a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz),
        );
        const spot = candidates.find(
          ([x, z]) => pointInPolygon(x, z, zone.polygon) && free(x, z, width),
        );
        if (spot) position = [spot[0], floorY(zone, spot[0], spot[1]) + 2.2, spot[1]];
      } else {
        const [x, y, z] = standSurface(venue, zone, (zone.fromDeg + zone.toDeg) / 2, 0.5);
        if (free(x, z, width)) position = [x, y + 2.2, z];
      }
      // Không còn chỗ cho nhãn mà không đè nhãn khác: bỏ qua. Tên khu vẫn hiện khi rê chuột / chạm
      // và ở bảng giá — một nhãn đè lên nhãn khác thì không ai đọc được cả hai.
      if (!position) {
        texture.dispose();
        return [];
      }
      taken.push({
        x0: position[0] - width / 2,
        x1: position[0] + width / 2,
        z0: position[2] - depth / 2,
        z1: position[2] + depth / 2,
      });
      return [{ id: zone.id, position, texture, scale: [width, worldHeight] as const }];
    });
  }, [venue]);
  useEffect(() => () => labels.forEach((label) => label.texture.dispose()), [labels]);

  // Cỡ chữ THỰC trên màn hình ở góc toàn cảnh. Khung nhỏ (điện thoại) thì cả khán phòng co lại và
  // nhãn chỉ còn vài điểm ảnh — chữ không đọc được thì không vẽ: tên khu vẫn có ở thẻ góc trên khi
  // chạm vào khu, và ở bảng giá.
  const size = useThree((state) => state.size);
  const readable = useMemo(() => {
    const first = labels[0];
    if (!first) return false;
    const distance = fitOverviewDistance(
      venue,
      size.width / Math.max(1, size.height),
      OVERVIEW_FOV,
    );
    const visibleHeight = 2 * distance * Math.tan(toRad(OVERVIEW_FOV) / 2);
    return (first.scale[1] / visibleHeight) * size.height >= 10;
  }, [labels, venue, size]);

  if (hidden || !readable) return null;
  return (
    <>
      {labels.map((label) => (
        <sprite
          key={label.id}
          position={label.position}
          scale={[label.scale[0], label.scale[1], 1]}
          renderOrder={10}
        >
          <spriteMaterial
            map={label.texture}
            transparent
            depthTest={false}
            depthWrite={false}
            fog={false}
            opacity={selectedZoneId === null || selectedZoneId === label.id ? 1 : 0.55}
          />
        </sprite>
      ))}
    </>
  );
}

/** Chữ trắng trên viên thuốc tối mờ — đọc được trên mọi màu khu. */
function labelTexture(text: string): { texture: THREE.CanvasTexture; aspect: number } {
  const fontPx = 40;
  const padX = 22;
  const height = 64;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const font = `600 ${fontPx}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  let width = 200;
  if (context) {
    context.font = font;
    width = Math.ceil(context.measureText(text).width) + padX * 2;
  }
  canvas.width = width;
  canvas.height = height;
  if (context) {
    context.font = font;
    context.fillStyle = 'rgba(8, 10, 22, 0.72)';
    const r = height / 2;
    context.beginPath();
    context.moveTo(r, 0);
    context.arcTo(width, 0, width, height, r);
    context.arcTo(width, height, 0, height, r);
    context.arcTo(0, height, 0, 0, r);
    context.arcTo(0, 0, width, 0, r);
    context.fill();
    context.fillStyle = '#f4f6ff';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, width / 2, height / 2 + 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: width / height };
}
