'use client';

import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  CROWD_STRIDE,
  bowlPoint,
  buildCrowd,
  categoryOf,
  floorY,
  standTriangles,
  zoneViewpoint,
} from './geometry';
import type { FloorZone, Point2, VenueEvent3D } from './types';

/**
 * Cảnh 3D của một khán phòng.
 *
 * Tệp này là nơi DUY NHẤT nhập `three`, và nó chỉ được tải qua `next/dynamic` với `ssr: false`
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
  /** `false` thì ngừng vẽ — khung ra khỏi màn hình hoặc tab bị ẩn. */
  active: boolean;
  onSelectZone?: (zoneId: string) => void;
  onHoverZone?: (zoneId: string | null) => void;
}

export default function Venue3DScene({
  venue,
  selectedZoneId,
  resetSignal,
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
      {/* Sương, đèn và giới hạn camera đều tính theo cỡ khán phòng (`overview.distance`): cùng một
          cảnh phải đúng cho cả sân vận động 200 mét lẫn phòng trà 20 mét. */}
      <fog
        attach="fog"
        args={[SKY, venue.overview.distance * 0.95, venue.overview.distance * 2.8]}
      />

      <ambientLight intensity={0.85} color="#97a3d6" />
      <directionalLight position={[80, 180, 140]} intensity={1.15} color="#dfe5ff" />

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
      <CameraRig venue={venue} selectedZoneId={selectedZoneId} resetSignal={resetSignal} />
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
 * Toàn cảnh (chưa chọn khu): camera bay quanh tâm sân, kéo để xoay, cuộn để lại gần.
 * Tại chỗ (đã chọn khu): camera ĐỨNG YÊN ở vị trí ghế, kéo chỉ để quay đầu, cuộn để phóng to như
 * ống nhòm. Không cho đi lại trong chế độ này là cố ý — câu hỏi khung nhìn này trả lời là "từ ghế
 * này thấy gì", và một camera trôi khỏi ghế thì trả lời một câu hỏi khác.
 *
 * Mọi chuyển động đi qua cùng một phép nội suy mũ, nên đổi khu, đổi chế độ hay kéo chuột đều
 * mượt như nhau và không phụ thuộc tốc độ khung hình.
 */
function CameraRig({
  venue,
  selectedZoneId,
  resetSignal,
}: Pick<Venue3DSceneProps, 'venue' | 'selectedZoneId' | 'resetSignal'>) {
  const gl = useThree((state) => state.gl);

  const pose = useMemo(() => {
    const zone = venue.zones.find((candidate) => candidate.id === selectedZoneId);
    return zone ? zoneViewpoint(venue, zone) : null;
  }, [venue, selectedZoneId]);

  const control = useRef({
    yaw: 0,
    pitch: 0,
    fov: SEAT_FOV,
    azimuth: 0,
    polar: toRad(venue.overview.polarDeg),
    distance: venue.overview.distance,
    started: false,
  });
  const scratch = useMemo(
    () => ({ goal: new THREE.Vector3(), goalLook: new THREE.Vector3(), look: new THREE.Vector3() }),
    [],
  );

  useEffect(() => {
    const state = control.current;
    state.yaw = 0;
    state.pitch = 0;
    state.fov = SEAT_FOV;
    state.azimuth = 0;
    state.polar = toRad(venue.overview.polarDeg);
    state.distance = venue.overview.distance;
  }, [venue, pose, resetSignal]);

  useEffect(() => {
    const element = gl.domElement;
    const seated = pose !== null;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      element.setPointerCapture(event.pointerId);
      element.style.cursor = 'grabbing';
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      lastX = event.clientX;
      lastY = event.clientY;
      const state = control.current;
      if (seated) {
        // Kéo theo kiểu "nắm lấy khung cảnh": một điểm ảnh ứng với đúng phần góc nó chiếm trên
        // màn hình, nên phóng to rồi thì cùng một cú kéo xoay ít đi — vật dưới ngón tay đi theo
        // ngón tay.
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
      dragging = false;
      if (element.hasPointerCapture(event.pointerId))
        element.releasePointerCapture(event.pointerId);
      element.style.cursor = 'grab';
    };
    const onWheel = (event: WheelEvent) => {
      // Lăn chuột thường là để cuộn trang. Chỉ phóng khi giữ Ctrl/⌘ hoặc chụm hai ngón trên
      // trackpad (trình duyệt gửi kèm ctrlKey) — như sơ đồ 2D. Trước đây khung này nuốt mọi cú lăn:
      // khách cuộn ngang qua là kẹt, và mô hình phóng to thu nhỏ ngoài ý muốn.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const state = control.current;
      if (seated) state.fov = clamp(state.fov + event.deltaY * 0.03, 24, 75);
      else {
        const home = venue.overview.distance;
        state.distance = clamp(
          state.distance * Math.exp(event.deltaY * 0.001),
          home * 0.4,
          home * 1.4,
        );
      }
    };

    element.style.cursor = 'grab';
    element.style.touchAction = 'none';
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
    // đó nó bay vào ghế, và người xem thấy ghế mình nằm ở đâu trong sân trước khi ngồi vào.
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
