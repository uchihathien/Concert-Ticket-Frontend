import { categoryOf, standSurface } from './geometry';
import type { Point2, VenueEvent3D, VenueZone } from './types';
import styles from './venue-3d.module.css';

const UNSOLD = '#3a3f52';
/** Cùng khe hở giữa hai khu liền nhau như khối khán đài 3D, để hai hình khớp nhau từng block. */
const GAP_DEG = 0.35;

/** Đường bao của một khu nhìn từ trên xuống. */
function outline(venue: VenueEvent3D, zone: VenueZone): Point2[] {
  if (zone.shape === 'floor') return zone.polygon;

  const from = Math.min(zone.fromDeg, zone.toDeg) + GAP_DEG;
  const to = Math.max(zone.fromDeg, zone.toDeg) - GAP_DEG;
  const steps = Math.max(2, Math.ceil((to - from) / 2));
  const inner: Point2[] = [];
  const outer: Point2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const deg = from + ((to - from) * i) / steps;
    const [x0, , z0] = standSurface(venue, zone, deg, 0);
    const [x1, , z1] = standSurface(venue, zone, deg, 1);
    inner.push([x0, z0]);
    outer.push([x1, z1]);
  }
  return [...inner, ...outer.reverse()];
}

const points = (polygon: Point2[]) =>
  polygon.map(([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`).join(' ');

/**
 * Sơ đồ chỗ TĨNH, vẽ từ chính mô hình 3D — nhìn thẳng từ trên xuống, sân khấu ở phía trên.
 *
 * <h3>Vì sao vẽ lại thay vì dùng ảnh sơ đồ của chương trình</h3>
 *
 * Ảnh sơ đồ của ban tổ chức là tác phẩm của họ; đem nó vào kho ảnh của mình là mang theo một câu
 * hỏi bản quyền không cần thiết. Quan trọng hơn: hình này và khung 3D sinh ra từ CÙNG một bộ số,
 * nên khu nào ở đâu trên sơ đồ thì đúng ở đó trong mô hình. Hai nguồn riêng thì sớm muộn cũng lệch.
 *
 * <h3>Bấm để chọn khu</h3>
 *
 * Có `onSelectZone` thì mỗi khu là một nút: bấm (hoặc Enter/Space) là chọn đúng mã khu tồn kho của
 * khối đó — khách không phải nhìn sơ đồ rồi tự dò trong danh sách. Mọi khối cùng mã khu sáng viền
 * cùng lúc. Khối không bán (xám) không bấm được. Tên khu in ngay trên khối nếu đủ chỗ.
 *
 * Không nhập `three`, nên nằm được trong gói đầu trang.
 */
export interface VenueMap2DProps {
  venue: VenueEvent3D;
  /** Mã khu tồn kho của một khối (lấy từ `Venue3DBinding.zoneCodeOf`); thiếu thì sơ đồ chỉ để xem. */
  zoneCodeOf?: (zoneId: string) => string | null;
  /** Khách bấm một khối: nhận mã khu tồn kho. */
  onSelectZone?: (zoneCode: string) => void;
  /** Mã khu đang chọn / đã có vé — các khối của chúng sáng viền. */
  highlightedZones?: ReadonlySet<string>;
  /** Một dòng hướng dẫn dưới sơ đồ. */
  hint?: string;
  /**
   * Tên hiển thị của một mã khu (đúng tên ở bảng giá bên cạnh). Thiếu thì dùng tên khối trong mô
   * hình — với mô hình dựng tay đó thường là mã khu, khách khó đối chiếu với bảng giá.
   */
  labelOf?: (zoneCode: string) => string | undefined;
  /** Khu hết chỗ trống ("held" tạm hết, "sold" hết vé): làm mờ và không bấm được. */
  stockOf?: (zoneCode: string) => 'held' | 'sold' | undefined;
}

/** Tâm khối bao và bề ngang/cao của một đa giác — đủ để đặt và co nhãn. */
function box(polygon: Point2[]) {
  const xs = polygon.map(([x]) => x);
  const zs = polygon.map(([, z]) => z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, width: x1 - x0, height: z1 - z0 };
}

/** Trọng tâm diện tích — khối cong (cung khán đài) thì tâm khối bao rơi ra ngoài khối. */
function centroid(polygon: Point2[]): Point2 {
  let area = 0;
  let cx = 0;
  let cz = 0;
  polygon.forEach(([x0, z0], i) => {
    const [x1, z1] = polygon[(i + 1) % polygon.length]!;
    const cross = x0 * z1 - x1 * z0;
    area += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  });
  if (Math.abs(area) < 1e-9) {
    const b = box(polygon);
    return [b.cx, b.cz];
  }
  return [cx / (3 * area), cz / (3 * area)];
}

export function VenueMap2D({
  venue,
  zoneCodeOf,
  onSelectZone,
  highlightedZones,
  hint,
  labelOf,
  stockOf,
}: VenueMap2DProps) {
  const zones = venue.zones
    .map((zone) => ({
      zone,
      polygon: outline(venue, zone),
      category: categoryOf(venue, zone),
      code: zone.categoryId !== null && zoneCodeOf ? zoneCodeOf(zone.id) : null,
    }))
    .map((entry) => ({
      ...entry,
      label: (entry.code !== null ? labelOf?.(entry.code) : undefined) ?? entry.zone.name,
    }));
  const interactive = onSelectZone !== undefined;

  const all = [
    ...zones.flatMap((entry) => entry.polygon),
    ...venue.stage.platforms.flatMap((platform) => platform.polygon),
  ];
  const pad = 4;
  const minX = Math.min(...all.map(([x]) => x)) - pad;
  const maxX = Math.max(...all.map(([x]) => x)) + pad;
  const minZ = Math.min(...all.map(([, z]) => z)) - pad;
  const maxZ = Math.max(...all.map(([, z]) => z)) + pad;

  // Nhãn "SÂN KHẤU" đặt giữa bục lớn nhất — bục đầu tiên trong cấu hình là sân khấu chính.
  const main = venue.stage.platforms[0]?.polygon ?? [];
  const stageX = main.reduce((sum, [x]) => sum + x, 0) / Math.max(1, main.length);
  const stageZ = main.reduce((sum, [, z]) => sum + z, 0) / Math.max(1, main.length);
  // Chữ co theo bề rộng sân khấu: rạp nhỏ (sân khấu ~10 m) mà giữ cỡ của sân vận động thì chữ
  // tràn ra đè lên khu ghế.
  const stageWidth =
    main.length > 0 ? Math.max(...main.map(([x]) => x)) - Math.min(...main.map(([x]) => x)) : 0;
  const label = venue.stage.label;
  const [stageTextX, stageTextZ] = label?.at ?? [stageX, stageZ];
  const stageFont = label?.size ?? Math.min(5.5, stageWidth / 6);
  // Cỡ chữ nhãn khu theo cỡ cả sơ đồ (≈ 11 px trên khung rộng 700 px), rồi co cho vừa khối. Khán
  // phòng ít khu thì khu to — nhãn được phép to gấp đôi.
  const labelMax = (maxX - minX) / (venue.categories.length <= 8 ? 36 : 60);

  return (
    <figure className={styles.map2d}>
      <svg
        className={styles.map2dSvg}
        viewBox={`${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`}
        role={interactive ? 'group' : 'img'}
        aria-label={`Sơ đồ chỗ ${venue.venueName}, sân khấu ở phía trên`}
      >
        {zones.map(({ zone, polygon, category, code, label: name }) => {
          const label = category
            ? name === category.name
              ? name
              : `${name} · ${category.name}`
            : `${zone.name} · không mở bán`;
          const picked = code !== null && (highlightedZones?.has(code) ?? false);
          const stock = code !== null ? stockOf?.(code) : undefined;
          const shape = (
            <polygon
              points={points(polygon)}
              fill={category?.color ?? UNSOLD}
              fillOpacity={stock ? 0.22 : category ? 0.92 : 0.55}
              stroke={picked ? '#ffffff' : '#070913'}
              strokeWidth={picked ? 3 : 0.45}
              vectorEffect={picked ? 'non-scaling-stroke' : undefined}
            >
              <title>
                {stock ? `${label} · ${stock === 'held' ? 'tạm hết vé' : 'hết vé'}` : label}
              </title>
            </polygon>
          );
          if (!interactive || code === null || stock) {
            return (
              <g key={zone.id} data-zone-code={code ?? undefined} data-stock={stock}>
                {shape}
              </g>
            );
          }
          const select = () => onSelectZone(code);
          return (
            <g
              key={zone.id}
              role="button"
              tabIndex={0}
              aria-label={name === code ? code : `${name} (${code})`}
              aria-pressed={picked}
              data-zone-code={code}
              className={styles.map2dZone}
              onClick={select}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  select();
                }
              }}
            >
              {shape}
            </g>
          );
        })}

        {/* Nhãn khu: in lên khối nếu chữ vừa, khối quá nhỏ thì thôi (tên vẫn có khi rê chuột). */}
        {zones.map(({ zone, polygon, category, label: name }) => {
          if (!category) return null;
          const { width, height } = box(polygon);
          // Khối cao và hẹp (dãy ghế dọc hai bên) thì in chữ dọc, theo chiều dài của khối.
          const sizeFor = (along: number, across: number) =>
            Math.min(labelMax, (along * 0.9) / (name.length * 0.62), across * 0.6);
          const flat = sizeFor(width, height);
          const upright = sizeFor(height, width);
          const vertical = upright > flat * 1.2;
          const fit = vertical ? upright : flat;
          if (fit < labelMax * 0.6) return null;
          const [x, z] = centroid(polygon);
          return (
            <text
              key={`label-${zone.id}`}
              x={x}
              y={z}
              transform={vertical ? `rotate(-90 ${x.toFixed(2)} ${z.toFixed(2)})` : undefined}
              fontSize={fit}
              fontWeight={700}
              fill="#ffffff"
              stroke="#070913"
              strokeWidth={fit * 0.18}
              paintOrder="stroke"
              textAnchor="middle"
              dominantBaseline="central"
              pointerEvents="none"
            >
              {name}
            </text>
          );
        })}

        {venue.stage.platforms.map((platform, index) => (
          <polygon
            key={index}
            points={points(platform.polygon)}
            fill={platform.color ?? '#eef1fb'}
            stroke="#070913"
            strokeWidth={0.45}
          />
        ))}

        {venue.obstructions.map((tower) => (
          <rect
            key={tower.id}
            x={tower.center[0] - tower.size[0] / 2}
            y={tower.center[1] - tower.size[1] / 2}
            width={tower.size[0]}
            height={tower.size[1]}
            fill="#11141f"
            stroke="#8089a8"
            strokeWidth={0.35}
          >
            <title>{tower.name}</title>
          </rect>
        ))}
        {venue.obstructions.map((tower) =>
          Math.min(...tower.size) >= 1.5 ? (
            <text
              key={`label-${tower.id}`}
              x={tower.center[0]}
              y={tower.center[1]}
              fontSize={Math.min(tower.size[1] * 0.45, tower.size[0] / (tower.name.length * 0.7))}
              fontWeight={700}
              fill="#c9cfe3"
              textAnchor="middle"
              dominantBaseline="central"
              pointerEvents="none"
            >
              {tower.name}
            </text>
          ) : null,
        )}

        {main.length > 0 ? (
          <text
            x={stageTextX}
            y={stageTextZ}
            fontSize={stageFont}
            fontWeight={700}
            fill="#070913"
            textAnchor="middle"
            dominantBaseline="central"
          >
            {label?.text ?? 'SÂN KHẤU'}
          </text>
        ) : null}
      </svg>

      <figcaption>
        {hint ? <p className={styles.map2dHint}>{hint}</p> : null}
        <ul className={styles.map2dLegend}>
          {venue.categories.map((category) => (
            <li key={category.id}>
              <span className={styles.dot} style={{ background: category.color }} />
              {(category.zoneCode ? labelOf?.(category.zoneCode) : undefined) ?? category.name}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
