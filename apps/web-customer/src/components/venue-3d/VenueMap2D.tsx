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
 * <h3>Không tương tác</h3>
 *
 * Đây là "ảnh": không bấm, không phóng to. Muốn ngồi thử một khu thì chuyển sang khung 3D — để
 * hai cách xem không giẫm vai nhau. Tên khu vẫn nằm trong `<title>` cho ai rê chuột qua.
 *
 * Không nhập `three`, nên nằm được trong gói đầu trang.
 */
export function VenueMap2D({ venue }: { venue: VenueEvent3D }) {
  const zones = venue.zones.map((zone) => ({
    zone,
    polygon: outline(venue, zone),
    category: categoryOf(venue, zone),
  }));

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
  const stageFont = Math.min(5.5, stageWidth / 6);

  return (
    <figure className={styles.map2d}>
      <svg
        className={styles.map2dSvg}
        viewBox={`${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`}
        role="img"
        aria-label={`Sơ đồ chỗ ${venue.venueName}, sân khấu ở phía trên`}
      >
        {zones.map(({ zone, polygon, category }) => (
          <polygon
            key={zone.id}
            points={points(polygon)}
            fill={category?.color ?? UNSOLD}
            fillOpacity={category ? 0.92 : 0.55}
            stroke="#070913"
            strokeWidth={0.45}
          >
            <title>
              {category ? `${zone.name} · ${category.name}` : `${zone.name} · không mở bán`}
            </title>
          </polygon>
        ))}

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

        {main.length > 0 ? (
          <text
            x={stageX}
            y={stageZ}
            fontSize={stageFont}
            fontWeight={700}
            fill="#070913"
            textAnchor="middle"
            dominantBaseline="central"
          >
            SÂN KHẤU
          </text>
        ) : null}
      </svg>

      <figcaption>
        <ul className={styles.map2dLegend}>
          {venue.categories.map((category) => (
            <li key={category.id}>
              <span className={styles.dot} style={{ background: category.color }} />
              {category.name}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
