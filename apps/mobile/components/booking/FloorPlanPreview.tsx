import type { FloorPlan, FloorPlanPoint, SeatMap } from '@nexaticket/ts-sdk';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Ellipse, G, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { ZoomableMap } from '@/components/map/ZoomableMap';

type SeatStatus = SeatMap['seats'][number]['status'];

/**
 * Màu trạng thái ghế — dùng chung cho chấm trên sơ đồ và chú thích bên dưới.
 *
 * Bản cũ: còn chỗ xanh tối `#2FAE6D`, đã giữ xám `#5A5A5A`, đã bán `#222222` trên nền khu
 * `#1C1C1C` — ghế đã bán gần như vô hình và "đã giữ" lẫn với "đã bán". Giờ ba trạng thái khác cả
 * sắc lẫn độ sáng: xanh lá (success), hổ phách (warn) và xám trung tính, đều nổi trên nền tối.
 */
export const SEAT_COLORS = {
  AVAILABLE: '#4ADE80',
  HELD: '#FBBF24',
  SOLD: '#6B6B6B',
} as const;

const STATUS_FILL: Record<SeatStatus, string> = {
  AVAILABLE: SEAT_COLORS.AVAILABLE,
  // Đang nằm trong một đơn chờ thanh toán: với khách cũng là "đã có người giữ".
  HELD: SEAT_COLORS.HELD,
  RESERVED: SEAT_COLORS.HELD,
  SOLD: SEAT_COLORS.SOLD,
  // Ghế khoá (lối đi, cột che…) không bán và không có trong chú thích: chỉ để mờ đi.
  BLOCKED: '#2A2A2A',
};


interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ZoneSummary {
  name: string;
  /** Số chỗ còn. Không có (trang chi tiết sự kiện không có tồn kho) thì không mờ khu nào. */
  available?: number;
}

/**
 * Sơ đồ khán phòng thu nhỏ của màn chọn vé.
 *
 * Quy ước toạ độ giống web (`SeatMapCanvas`) và trình sửa sơ đồ của ban tổ chức: `stage.x/y` là
 * TÂM sân khấu. Bản cũ coi đó là góc trên-trái nên sân khấu lệch nửa bề rộng sang phải và nửa bề
 * sâu xuống dưới, đè lên khu gần sân khấu.
 */
export function FloorPlanPreview({
  plan,
  seats,
  zoneSummaries,
  selected,
  onSelectZone,
  zoneColors,
  captions,
  onGestureActive,
}: {
  plan: FloorPlan;
  seats: SeatMap['seats'];
  /** Tên và số chỗ còn của từng khu, lấy từ CHÍNH danh sách hạng vé để hai nơi luôn khớp. */
  zoneSummaries: Map<string, ZoneSummary>;
  selected: Set<string>;
  onSelectZone?: (zoneCode: string) => void;
  /** Màu hạng vé theo khu (`zoneColorsByPrice`) — cùng màu với chấm ở bảng giá và với web. */
  zoneColors?: ReadonlyMap<string, string>;
  /** Dòng phụ dưới tên khu (vd giá); không có thì hiện số chỗ còn như màn chọn vé. */
  captions?: ReadonlyMap<string, string>;
  onGestureActive?: (active: boolean) => void;
}) {
  const window = useWindowDimensions();
  const { stage, zones } = plan;
  const frame = contentBox(plan, seats);
  const viewBox = `${frame.x} ${frame.y} ${frame.width} ${frame.height}`;
  const aspect = frame.width / frame.height;
  // Cỡ chữ chuẩn theo khung nhìn, để sơ đồ nhỏ hay lớn thì chữ vẫn cùng cỡ trên màn hình.
  const baseFont = Math.max(frame.width, frame.height) / 24;
  const seatRadius = seatRadiusFor(seats, frame);

  const stageFont = Math.min(baseFont, stage.height * 0.42, stage.width / (8 * 0.62));
  const stageLeft = stage.x - stage.width / 2;
  const stageTop = stage.y - stage.height / 2;

  const renderSvg = () => (
        <Svg width="100%" height="100%" viewBox={viewBox} preserveAspectRatio="xMidYMid meet">
          {stage.shape === 'CIRCLE' ? (
            <Ellipse cx={stage.x} cy={stage.y} rx={stage.width / 2} ry={stage.height / 2} fill="#E5E5E5" />
          ) : (
            <Rect
              x={stageLeft}
              y={stageTop}
              width={stage.width}
              height={stage.height}
              // THRUST là sân khấu nhô ra giữa khán đài: bo tròn mạnh như bản web.
              rx={stage.shape === 'THRUST' ? Math.min(stage.width, stage.height) / 2 : Math.min(0.6, stage.height / 4)}
              fill="#E5E5E5"
            />
          )}
          <SvgText
            x={stage.x}
            y={stage.y + stageFont * 0.36}
            textAnchor="middle"
            fill="#090909"
            fontSize={stageFont}
            fontWeight="700"
            letterSpacing={stageFont * 0.08}>
            SÂN KHẤU
          </SvgText>

          {zones.map((zone) => {
            const isSelected = selected.has(zone.zoneCode);
            const soldOut = zoneSummaries.get(zone.zoneCode)?.available === 0;
            const color = zoneColors?.get(zone.zoneCode);
            // Có màu hạng vé thì nền khu mang màu đó (như web: pha 62% màu với nền tối); chọn thì
            // đậm hẳn lên và viền trắng.
            const fill = color ?? (isSelected ? '#FFFFFF' : '#1C1C1C');
            const fillOpacity = color
              ? isSelected ? 0.95 : soldOut ? 0.25 : 0.62
              : isSelected ? 0.16 : soldOut ? 0.45 : 1;
            return (
              <Polygon
                key={zone.zoneCode}
                points={zone.outline.map((point) => `${point.x},${point.y}`).join(' ')}
                fill={fill}
                fillOpacity={fillOpacity}
                stroke={isSelected ? '#FFFFFF' : color ?? '#525252'}
                strokeWidth={isSelected ? baseFont * 0.16 : baseFont * 0.07}
                strokeLinejoin="round"
                onPress={onSelectZone ? () => onSelectZone(zone.zoneCode) : undefined}
              />
            );
          })}

          {seats.map((seat) =>
            seat.posX !== null && seat.posY !== null ? (
              <Circle
                key={seat.id}
                cx={seat.posX}
                cy={seat.posY}
                r={seatRadius}
                fill={STATUS_FILL[seat.status] ?? SEAT_COLORS.SOLD}
                pointerEvents="none"
              />
            ) : null,
          )}

          {zones.map((zone) => {
            const summary = zoneSummaries.get(zone.zoneCode);
            if (!summary) return null;
            const caption =
              captions?.get(zone.zoneCode) ??
              (summary.available === undefined ? '' : summary.available > 0 ? `còn ${summary.available}` : 'hết chỗ');
            return (
              <ZoneLabel
                key={zone.zoneCode}
                outline={zone.outline}
                name={summary.name}
                caption={caption}
                baseFont={baseFont}
                highlighted={selected.has(zone.zoneCode)}
              />
            );
          })}
        </Svg>
  );

  return (
    <View>
      <ZoomableMap
        aspectRatio={aspect}
        maxHeight={Math.min(window.height * 0.6, 420)}
        label={`Sơ đồ khán phòng ${plan.venueName}`}
        renderContent={renderSvg}
        onGestureActive={onGestureActive}
      />
      <Text style={styles.caption}>{plan.venueName}</Text>
    </View>
  );
}

/**
 * Tên khu đặt giữa khung bao của khu, hai dòng (tên, rồi số chỗ còn) như web. Chữ có viền tối để
 * vẫn đọc được khi nằm đè lên các chấm ghế; khu hẹp thì chữ tự thu nhỏ để không tràn ra ngoài.
 */
function ZoneLabel({
  outline,
  name,
  caption,
  baseFont,
  highlighted,
}: {
  outline: FloorPlanPoint[];
  name: string;
  caption: string;
  baseFont: number;
  highlighted: boolean;
}) {
  const box = boundsOf(outline);
  const longest = Math.max(name.length, caption.length, 4);
  const size = Math.max(baseFont * 0.55, Math.min(baseFont, (box.width * 0.8) / (longest * 0.58), box.height / 2.6));
  const centreX = box.x + box.width / 2;
  const centreY = box.y + box.height / 2;
  const nameY = centreY - size * 0.2;
  const captionY = nameY + size * 1.1;
  const halo = { stroke: '#090909', strokeWidth: size * 0.32, strokeLinejoin: 'round' as const };

  return (
    <G pointerEvents="none">
      {/* Lượt vẽ đầu là viền tối, lượt sau là chữ — react-native-svg không có paint-order. */}
      <SvgText x={centreX} y={nameY} textAnchor="middle" fontSize={size} fontWeight="800" fill="#090909" {...halo}>
        {name}
      </SvgText>
      <SvgText x={centreX} y={nameY} textAnchor="middle" fontSize={size} fontWeight="800" fill="#FFFFFF">
        {name}
      </SvgText>
      <SvgText x={centreX} y={captionY} textAnchor="middle" fontSize={size * 0.78} fill="#090909" {...halo}>
        {caption}
      </SvgText>
      <SvgText x={centreX} y={captionY} textAnchor="middle" fontSize={size * 0.78} fill={highlighted ? '#FFFFFF' : '#BDBDBD'}>
        {caption}
      </SvgText>
    </G>
  );
}

/**
 * Khung nhìn ôm sát những gì thực sự được vẽ: sân khấu (theo tâm), đường bao các khu và các ghế,
 * cộng một lề nhỏ. Không dùng `bounds` khai báo của sơ đồ: bản cũ dựa vào nó cộng chiều cao cố định
 * 230 nên sơ đồ hẹp hay rộng đều thừa khoảng trống hai bên hoặc trên dưới.
 */
function contentBox(plan: FloorPlan, seats: SeatMap['seats']): Box {
  const { stage } = plan;
  const points: FloorPlanPoint[] = [
    ...plan.zones.flatMap((zone) => zone.outline),
    { x: stage.x - stage.width / 2, y: stage.y - stage.height / 2 },
    { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 },
    ...seats.flatMap((seat) => (seat.posX !== null && seat.posY !== null ? [{ x: seat.posX, y: seat.posY }] : [])),
  ];
  if (points.length === 0) {
    const { bounds } = plan;
    return { x: bounds.minX, y: bounds.minY, width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY };
  }
  const box = boundsOf(points);
  const pad = Math.max(box.width, box.height) * 0.02 + 0.4;
  return { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
}

/** Bán kính chấm ghế theo khoảng cách ghế thật: lấy 35% khoảng cách nhỏ nhất giữa hai ghế mẫu. */
function seatRadiusFor(seats: SeatMap['seats'], frame: Box): number {
  const placed = seats.filter((seat) => seat.posX !== null && seat.posY !== null).slice(0, 60);
  let nearest = Infinity;
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const dx = (placed[i].posX as number) - (placed[j].posX as number);
      const dy = (placed[i].posY as number) - (placed[j].posY as number);
      const distance = Math.hypot(dx, dy);
      if (distance > 0 && distance < nearest) nearest = distance;
    }
  }
  const fallback = Math.max(frame.width, frame.height) / 160;
  return Number.isFinite(nearest) ? clamp(nearest * 0.35, fallback * 0.6, fallback * 2.5) : fallback;
}

function boundsOf(points: FloorPlanPoint[]): Box {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

const styles = StyleSheet.create({
  caption: { color: '#999999', fontSize: 10, fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 6 },
});
