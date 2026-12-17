'use client';

import {
  ApiError,
  floorPlanRect,
  floorPlanViewBox,
  outlinePath,
  useConfigureVenueZones,
  useFloorPlanPreview,
  type AdminVenue,
  type ConfigureZonesRequest,
  type FloorPlan,
  type LayoutShape,
  type StageShape,
  type ZoneInput,
} from '@nexaticket/ts-sdk';
import {
  Button,
  ErrorState,
  Input,
  Select,
  Skeleton,
  cx,
  useDebouncedValue,
  useToast,
} from '@nexaticket/ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './floor-plan-editor.module.css';

/** Gắn vào `className` của Modal chứa trình sửa để có đủ chỗ cho khung vẽ. */
export const floorPlanDialogClassName = styles.editorDialog;

export interface FloorPlanEditorProps {
  organizationId: string;
  venue: AdminVenue;
  onSaved: () => void;
}

const STAGE_SHAPES: Array<{ value: StageShape; label: string }> = [
  { value: 'RECTANGLE', label: 'Hộp chữ nhật' },
  { value: 'CIRCLE', label: 'Tròn giữa khán phòng' },
  { value: 'THRUST', label: 'Nhô ra (chữ U)' },
];

/**
 * Ảnh nền để đồ theo — thường là ảnh sơ đồ tĩnh ban tổ chức đã có. Ảnh chỉ nằm trong trình duyệt
 * (object URL), không tải lên đâu cả: nó là thước để kéo khu cho khớp, còn thứ được lưu vẫn là
 * toạ độ khu. Vị trí, độ rộng, độ mờ của ảnh nhớ theo từng địa điểm trong sessionStorage (dự án cấm
 * localStorage) để chọn lại đúng ảnh ấy trong phiên làm việc là khớp ngay.
 */
interface TraceImage {
  url: string | null;
  /** Rộng / cao của ảnh, đọc khi ảnh tải xong. */
  aspect: number;
  /** Góc trên-trái và bề ngang, theo đơn vị mặt bằng (mét). */
  x: number;
  y: number;
  width: number;
  opacity: number;
}

const DEFAULT_TRACE: TraceImage = { url: null, aspect: 1, x: -25, y: -12, width: 50, opacity: 0.5 };

const traceKey = (venueId: string) => `nexaticket.floor-plan-trace.${venueId}`;

function loadTrace(venueId: string): TraceImage {
  try {
    const raw = window.sessionStorage.getItem(traceKey(venueId));
    if (!raw) return DEFAULT_TRACE;
    const saved = JSON.parse(raw) as Partial<TraceImage>;
    return { ...DEFAULT_TRACE, ...saved, url: null };
  } catch {
    return DEFAULT_TRACE;
  }
}

function saveTrace(venueId: string, trace: TraceImage) {
  try {
    const { x, y, width, opacity } = trace;
    window.sessionStorage.setItem(traceKey(venueId), JSON.stringify({ x, y, width, opacity }));
  } catch {
    // Chế độ ẩn danh hay hết hạn mức: mất chỗ nhớ căn chỉnh, sơ đồ vẫn dùng được.
  }
}

const LAYOUT_SHAPES: Array<{ value: LayoutShape; label: string }> = [
  { value: 'GRID', label: 'Khối chữ nhật' },
  { value: 'ARC', label: 'Cung tròn' },
];

/**
 * Trình sửa sơ đồ khán phòng.
 *
 * <h3>Frontend không tính một toạ độ nào</h3>
 *
 * Mọi thứ vẽ ra đây đều đến từ `…/floor-plan/preview` của backend — cùng phép tính sẽ chạy lúc
 * publish. Chép công thức trong `ZoneLayout` sang TypeScript sẽ nhanh hơn một lời gọi mạng, nhưng
 * nó tạo bản cài đặt thứ hai của cùng phép tính, và bản lệch là bản ban tổ chức nhìn thấy lúc
 * quyết định mua 5.000 chỗ ngồi.
 *
 * <h3>Kéo cho vị trí, số cho góc</h3>
 *
 * Vị trí là thứ khổ sở khi nhập bằng số và dễ khi kéo. Góc quét và bán kính thì ngược lại: kéo ra
 * một cung 137° là tai nạn, gõ 140 thì không. Nên mỗi thứ dùng cách nhập hợp với nó.
 *
 * <h3>Khu chưa đặt vị trí</h3>
 *
 * Bản nháp gửi lên có thể thiếu `layout` — bố cục tự động xếp khu ấy xuống dưới sân khấu. Nhưng
 * bản **xem trước trả về** luôn có `layout` đã giải, nên lần kéo đầu tiên ghim khu tại đúng chỗ nó
 * đang đứng thay vì làm nó nhảy về gốc toạ độ.
 */
export function FloorPlanEditor({ organizationId, venue, onSaved }: FloorPlanEditorProps) {
  const toast = useToast();
  const save = useConfigureVenueZones(organizationId, venue.id);

  const [draft, setDraft] = useState<ConfigureZonesRequest>(() => initialDraft(venue));
  const [selected, setSelected] = useState<string | null>(venue.zones[0]?.zoneCode ?? null);

  // Xem trước chậm lại một nhịp: kéo một khu bắn ra hàng chục lần cập nhật, và mỗi lần là một lời
  // gọi mạng nếu không có bước này.
  const settled = useDebouncedValue(draft, 250);
  const preview = useFloorPlanPreview(organizationId, venue.id, settled);

  const zone = draft.zones.find((item) => item.zoneCode === selected) ?? null;

  const [trace, setTrace] = useState<TraceImage>(DEFAULT_TRACE);
  useEffect(() => setTrace(loadTrace(venue.id)), [venue.id]);
  useEffect(() => {
    if (trace.url) saveTrace(venue.id, trace);
  }, [venue.id, trace]);
  // Trả object URL khi đổi ảnh hay đóng trình sửa, không thì ảnh nằm lại trong bộ nhớ tab.
  useEffect(() => {
    const url = trace.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [trace.url]);

  const patchZone = useCallback((zoneCode: string, patch: Partial<ZoneInput>) => {
    setDraft((current) => ({
      ...current,
      zones: current.zones.map((item) =>
        item.zoneCode === zoneCode ? { ...item, ...patch } : item,
      ),
    }));
  }, []);

  // Khu chưa có `layout` là khu hệ thống tự xếp thành một cột dưới sân khấu. Trang khách không dựng
  // 3D từ vị trí giả đó (xem `seat-map-views.ts` bên web-customer), nên phải nói rõ ở đây — nơi
  // duy nhất sửa được — thay vì để ban tổ chức tự hỏi vì sao không có nút 3D.
  const unplaced = draft.zones.filter((item) => !item.layout).map((item) => item.zoneCode);
  const standingOnly = draft.zones.every((item) => item.kind === 'STANDING');

  function removeZone(zoneCode: string) {
    if (draft.zones.length <= 1) return;
    const ok = window.confirm(
      `Xoá khu ${zoneCode}? Hạng vé của khu này ở các sự kiện còn nháp cũng bị xoá khi lưu sơ đồ.`,
    );
    if (!ok) return;
    const rest = draft.zones.filter((item) => item.zoneCode !== zoneCode);
    setDraft((current) => ({
      ...current,
      zones: current.zones.filter((item) => item.zoneCode !== zoneCode),
    }));
    setSelected(rest[0]?.zoneCode ?? null);
  }

  // Lỗi lưu hiện tại chỗ và ở lại: toast tự tắt sau vài giây, ban tổ chức đóng hộp mà không biết
  // lần lưu đã bị từ chối, mở lại thì thấy khu "tự về chỗ cũ".
  const [saveError, setSaveError] = useState<string | null>(null);

  async function commit() {
    setSaveError(null);
    try {
      await save.mutateAsync(draft);
      toast.show({ tone: 'success', message: 'Đã lưu sơ đồ' });
      onSaved();
    } catch (error) {
      toast.showError(error instanceof ApiError ? error : null);
      setSaveError(
        error instanceof ApiError && error.status === 409
          ? `Chưa lưu được: ${error.message}. Địa điểm này đã khoá sơ đồ vì có sự kiện từng lên bán — “Gỡ bán” không mở khoá lại. Cách duy nhất là tạo địa điểm mới, thêm khu và đặt vị trí ở đó, rồi tạo sự kiện mới tại địa điểm ấy.`
          : `Chưa lưu được: ${error instanceof Error ? error.message : 'lỗi không rõ'}. Vị trí vừa kéo vẫn còn trong hộp này, đừng đóng hộp.`,
      );
    }
  }

  return (
    <div className={styles.layout}>
      <div className={styles.canvasColumn}>
        {preview.isPending ? (
          <Skeleton height={360} />
        ) : preview.isError ? (
          // 422 ở đây gần như luôn là bản nháp chưa hợp lệ — cung thiếu bán kính, góc quét ngược.
          // Thông báo của backend nói đúng chỗ sai, nên hiện nguyên văn thay vì diễn giải lại.
          <ErrorState
            error={preview.error instanceof ApiError ? preview.error : null}
            onRetry={() => void preview.refetch()}
          />
        ) : (
          <PlanCanvas
            plan={preview.data}
            trace={trace.url ? trace : null}
            selected={selected}
            onSelect={setSelected}
            onMove={(zoneCode, originX, originY) => {
              const current = preview.data.zones.find((item) => item.zoneCode === zoneCode);
              if (!current) return;
              // Ghim bằng bố cục ĐÃ GIẢI: khu đang ở chế độ tự xếp sẽ giữ nguyên hình dạng và góc
              // của nó, chỉ đổi chỗ đứng.
              patchZone(zoneCode, {
                layout: {
                  shape: current.layout.shape,
                  originX,
                  originY,
                  rotationDeg: current.layout.rotationDeg ?? undefined,
                  innerRadius: current.layout.innerRadius ?? undefined,
                  startAngleDeg: current.layout.startAngleDeg ?? undefined,
                  endAngleDeg: current.layout.endAngleDeg ?? undefined,
                },
              });
            }}
          />
        )}
        <p className={styles.hint}>
          Kéo một khu để đổi chỗ. Góc quét và bán kính nhập ở cột bên phải. Có sẵn ảnh sơ đồ? Đặt nó
          làm ảnh nền rồi kéo khu khớp lên — sơ đồ 2D/3D cho khách dựng từ chính các khu này.
        </p>
      </div>

      <div className={styles.controls}>
        <TraceControls
          trace={trace}
          onChange={(patch) => setTrace((current) => ({ ...current, ...patch }))}
        />

        <StageControls
          stage={draft.stage}
          onChange={(stage) => setDraft((current) => ({ ...current, stage }))}
        />

        <section className={styles.group}>
          <h3 className={styles.groupTitle}>Khu vực</h3>
          <div className={styles.zoneTabs}>
            {draft.zones.map((item) => (
              <button
                key={item.zoneCode}
                type="button"
                className={cx(styles.zoneTab, item.zoneCode === selected && styles.zoneTabOn)}
                onClick={() => setSelected(item.zoneCode)}
              >
                {item.zoneCode}
              </button>
            ))}
          </div>

          {zone ? (
            <ZoneControls
              zone={zone}
              onChange={(patch) => patchZone(zone.zoneCode, patch)}
              onPin={
                preview.data
                  ? () => {
                      const solved = preview.data.zones.find(
                        (item) => item.zoneCode === zone.zoneCode,
                      );
                      if (!solved) return;
                      patchZone(zone.zoneCode, {
                        layout: {
                          shape: solved.layout.shape,
                          originX: solved.layout.originX,
                          originY: solved.layout.originY,
                          rotationDeg: solved.layout.rotationDeg ?? undefined,
                          innerRadius: solved.layout.innerRadius ?? undefined,
                          startAngleDeg: solved.layout.startAngleDeg ?? undefined,
                          endAngleDeg: solved.layout.endAngleDeg ?? undefined,
                        },
                      });
                    }
                  : undefined
              }
              onRemove={draft.zones.length > 1 ? () => removeZone(zone.zoneCode) : undefined}
            />
          ) : null}
        </section>

        <p
          className={unplaced.length > 0 || standingOnly ? styles.warning : styles.ok}
          role="status"
        >
          {standingOnly
            ? 'Địa điểm chỉ có khu đứng: trang khách không hiện sơ đồ 2D/3D, chỉ có bảng giá và ảnh sơ đồ.'
            : unplaced.length > 0
              ? `Còn ${unplaced.length} khu chưa đặt vị trí (${unplaced.slice(0, 6).join(', ')}${
                  unplaced.length > 6 ? ', …' : ''
                }) nên trang khách chưa có Góc nhìn 3D. Kéo từng khu, hoặc chọn khu rồi bấm “Ghim tại chỗ này”, sau đó lưu.`
              : 'Mọi khu đã có vị trí: sau khi lưu, trang khách có Sơ đồ 2D và Góc nhìn 3D.'}
        </p>

        {saveError ? (
          <p className={styles.saveError} role="alert">
            {saveError}
          </p>
        ) : null}

        <div className={styles.actions}>
          <Button loading={save.isPending} onClick={() => void commit()}>
            Lưu sơ đồ
          </Button>
          <Button variant="secondary" onClick={() => setDraft(initialDraft(venue))}>
            Về như cũ
          </Button>
        </div>

        {/*
          Nói trước hậu quả, không để người dùng phát hiện sau khi bấm. Hai cửa chặn này nằm ở
          `ConfigureVenueZonesHandler`, và lỗi nó trả về đọc rất khó hiểu nếu không biết luật.
        */}
        <p className={styles.warning}>
          Lưu sơ đồ sẽ bị từ chối nếu địa điểm này đã có sự kiện <b>từng lên bán</b> — tồn kho đã
          dựng theo đúng những mã khu hiện tại, và ghế đã bán vẫn thuộc về người mua. “Gỡ bán”{' '}
          <b>không mở khoá lại</b>: sự kiện chuyển sang “đã rút xuống”, vẫn khác bản nháp. Địa điểm
          đã khoá thì phải tạo địa điểm mới và tạo sự kiện ở đó. Hãy dựng xong sơ đồ <b>trước</b>{' '}
          khi xuất bản sự kiện đầu tiên.
        </p>
      </div>
    </div>
  );
}

// --- khung vẽ ---------------------------------------------------------------

function PlanCanvas({
  plan,
  trace,
  selected,
  onSelect,
  onMove,
}: {
  plan: FloorPlan;
  trace: TraceImage | null;
  selected: string | null;
  onSelect: (zoneCode: string) => void;
  onMove: (zoneCode: string, originX: number, originY: number) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{
    zoneCode: string;
    x: number;
    y: number;
    originX: number;
    originY: number;
  } | null>(null);
  // Độ dời của khu đang kéo, vẽ ngay tại chỗ. Server chỉ được hỏi một lần khi thả chuột: hỏi theo
  // từng nhịp di chuột thì khu đứng yên cho tới khi mạng trả lời, và trông như không kéo được.
  // Giữ độ dời sau khi thả cho tới khi bản xem trước mới về, để khu không giật ngược về chỗ cũ.
  const [offset, setOffset] = useState<{ zoneCode: string; dx: number; dy: number } | null>(null);
  useEffect(() => {
    if (!dragRef.current) setOffset(null);
  }, [plan]);

  const traceHeight = trace ? trace.width / trace.aspect : 0;
  // Khung nhìn phải ôm cả ảnh nền, không thì phần ảnh nằm ngoài các khu bị cắt và không đồ được.
  const rect = useMemo(() => {
    const base = floorPlanRect(plan.bounds);
    if (!trace) return base;
    const minX = Math.min(base.x, trace.x);
    const minY = Math.min(base.y, trace.y);
    const maxX = Math.max(base.x + base.width, trace.x + trace.width);
    const maxY = Math.max(base.y + base.height, trace.y + traceHeight);
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  }, [plan.bounds, trace, traceHeight]);

  return (
    <svg
      ref={svgRef}
      className={styles.canvas}
      viewBox={floorPlanViewBox(rect)}
      role="group"
      aria-label={`Sơ đồ ${plan.venueName}`}
      data-tracing={trace ? '' : undefined}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        const svg = svgRef.current;
        if (!drag || !svg) return;

        // Đổi khoảng dịch của con trỏ (pixel) sang đơn vị mặt bằng. Không có phép quy đổi này thì
        // cùng một cú kéo dịch khác nhau tuỳ kích thước cửa sổ.
        // SVG co theo kiểu `meet`: một hệ số chung cho cả hai trục, là hệ số của trục chật hơn.
        const box = svg.getBoundingClientRect();
        const scale = Math.max(rect.width / box.width, rect.height / box.height);
        const dx = (event.clientX - drag.x) * scale;
        const dy = (event.clientY - drag.y) * scale;
        setOffset({ zoneCode: drag.zoneCode, dx, dy });
      }}
      onPointerUp={() => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag || !offset || offset.zoneCode !== drag.zoneCode) {
          setOffset(null);
          return;
        }
        // Làm tròn 0,5 đơn vị: toạ độ lưu ở NUMERIC(8,2), và một khu đặt ở 12,3847 không chính xác
        // hơn một khu đặt ở 12,5 — chỉ khó đọc hơn khi cần chỉnh tay.
        const originX = round(drag.originX + offset.dx);
        const originY = round(drag.originY + offset.dy);
        if (originX === drag.originX && originY === drag.originY) {
          setOffset(null);
          return;
        }
        setOffset({
          zoneCode: drag.zoneCode,
          dx: originX - drag.originX,
          dy: originY - drag.originY,
        });
        onMove(drag.zoneCode, originX, originY);
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setOffset(null);
      }}
    >
      {trace?.url ? (
        <image
          href={trace.url}
          x={trace.x}
          y={trace.y}
          width={trace.width}
          height={traceHeight}
          opacity={trace.opacity}
          preserveAspectRatio="none"
          pointerEvents="none"
        />
      ) : null}

      <Stage plan={plan} />

      {plan.zones.map((zone) => (
        <g
          key={zone.zoneCode}
          className={styles.zoneGroup}
          transform={
            offset && offset.zoneCode === zone.zoneCode
              ? `translate(${offset.dx} ${offset.dy})`
              : undefined
          }
        >
          <path
            d={outlinePath(zone.outline)}
            className={cx(
              styles.zoneShape,
              zone.kind === 'STANDING' && styles.zoneStanding,
              zone.zoneCode === selected && styles.zoneSelected,
            )}
            onPointerDown={(event) => {
              onSelect(zone.zoneCode);
              event.currentTarget.setPointerCapture?.(event.pointerId);
              dragRef.current = {
                zoneCode: zone.zoneCode,
                x: event.clientX,
                y: event.clientY,
                originX: zone.layout.originX,
                originY: zone.layout.originY,
              };
            }}
          >
            <title>{`${zone.name} — ${zone.seatCount} chỗ`}</title>
          </path>

          <text
            x={centreX(zone.outline)}
            y={centreY(zone.outline)}
            className={styles.zoneLabel}
            pointerEvents="none"
          >
            {zone.zoneCode}
          </text>
        </g>
      ))}
    </svg>
  );
}

function Stage({ plan }: { plan: FloorPlan }) {
  const { stage } = plan;

  return (
    <g className={styles.stage}>
      {stage.shape === 'CIRCLE' ? (
        <circle cx={stage.x} cy={stage.y} r={stage.width / 2} />
      ) : (
        <rect
          x={stage.x - stage.width / 2}
          y={stage.y - stage.height / 2}
          width={stage.width}
          height={stage.height}
          rx={stage.shape === 'THRUST' ? Math.min(stage.width, stage.height) / 2 : 0.6}
        />
      )}
      <text x={stage.x} y={stage.y} className={styles.stageLabel}>
        SÂN KHẤU
      </text>
    </g>
  );
}

// --- bảng điều khiển ---------------------------------------------------------

function StageControls({
  stage,
  onChange,
}: {
  stage: ConfigureZonesRequest['stage'];
  onChange: (stage: ConfigureZonesRequest['stage']) => void;
}) {
  const current = stage ?? { shape: 'RECTANGLE' as StageShape, x: 0, y: -7, width: 24, height: 4 };
  const circle = current.shape === 'CIRCLE';

  return (
    <section className={styles.group}>
      <h3 className={styles.groupTitle}>Sân khấu</h3>

      <Select
        label="Hình dạng"
        value={current.shape}
        options={STAGE_SHAPES}
        onChange={(event) => onChange({ ...current, shape: event.target.value as StageShape })}
      />
      <div className={styles.pair}>
        <NumberField
          label="Ngang (x)"
          value={current.x}
          onChange={(x) => onChange({ ...current, x })}
        />
        <NumberField
          label="Dọc (y)"
          value={current.y}
          onChange={(y) => onChange({ ...current, y })}
        />
      </div>
      <div className={styles.pair}>
        <NumberField
          label={circle ? 'Đường kính' : 'Bề ngang'}
          value={current.width}
          min={1}
          onChange={(width) => onChange({ ...current, width })}
        />
        {/* Sân khấu tròn lấy `width` làm đường kính, nên ô chiều sâu không có nghĩa gì. */}
        {circle ? null : (
          <NumberField
            label="Chiều sâu"
            value={current.height ?? 4}
            min={1}
            onChange={(height) => onChange({ ...current, height })}
          />
        )}
      </div>
    </section>
  );
}

function ZoneControls({
  zone,
  onChange,
  onPin,
  onRemove,
}: {
  zone: ZoneInput;
  onChange: (patch: Partial<ZoneInput>) => void;
  /** Ghim khu đang tự xếp tại đúng chỗ nó đang đứng — thay cho việc phải kéo nó một chút. */
  onPin?: () => void;
  /** Vắng khi đây là khu cuối cùng: địa điểm không có khu thì không bán được gì. */
  onRemove?: () => void;
}) {
  const layout = zone.layout;
  const arc = layout?.shape === 'ARC';

  return (
    <div className={styles.zoneForm}>
      <p className={styles.zoneMeta}>
        {zone.name} ·{' '}
        {zone.kind === 'SEATED'
          ? `${(zone.rowCount ?? 0) * (zone.seatsPerRow ?? 0)} ghế`
          : `${zone.capacity ?? 0} chỗ đứng`}
      </p>

      {/* Sức chứa của hạng vé lấy từ đây — trang sự kiện không có ô nhập sức chứa riêng. */}
      {zone.kind === 'SEATED' ? (
        <div className={styles.pair}>
          <IntField
            label="Số hàng"
            value={zone.rowCount ?? 1}
            onChange={(rowCount) => onChange({ rowCount })}
          />
          <IntField
            label="Ghế mỗi hàng"
            value={zone.seatsPerRow ?? 1}
            onChange={(seatsPerRow) => onChange({ seatsPerRow })}
          />
        </div>
      ) : (
        <IntField
          label="Sức chứa (chỗ đứng)"
          value={zone.capacity ?? 1}
          onChange={(capacity) => onChange({ capacity })}
        />
      )}

      <Select
        label="Cách xếp"
        value={layout?.shape ?? 'GRID'}
        options={LAYOUT_SHAPES}
        onChange={(event) => {
          const shape = event.target.value as LayoutShape;
          onChange({
            layout: {
              shape,
              originX: layout?.originX ?? 0,
              originY: layout?.originY ?? 0,
              // Cung cần ba con số mà khối chữ nhật không có. Thiếu chúng thì backend trả 422, nên
              // điền mặc định dùng được ngay thay vì để người dùng đối mặt một lỗi đỏ.
              ...(shape === 'ARC'
                ? { innerRadius: layout?.innerRadius ?? 12, startAngleDeg: 20, endAngleDeg: 160 }
                : { rotationDeg: layout?.rotationDeg ?? 0 }),
            },
          });
        }}
      />

      {layout ? (
        <>
          <div className={styles.pair}>
            <NumberField
              label="Ngang (x)"
              value={layout.originX}
              onChange={(originX) => onChange({ layout: { ...layout, originX } })}
            />
            <NumberField
              label="Dọc (y)"
              value={layout.originY}
              onChange={(originY) => onChange({ layout: { ...layout, originY } })}
            />
          </div>

          {arc ? (
            <>
              <NumberField
                label="Bán kính hàng đầu"
                value={layout.innerRadius ?? 12}
                min={1}
                onChange={(innerRadius) => onChange({ layout: { ...layout, innerRadius } })}
              />
              <div className={styles.pair}>
                <NumberField
                  label="Góc bắt đầu (°)"
                  value={layout.startAngleDeg ?? 20}
                  onChange={(startAngleDeg) => onChange({ layout: { ...layout, startAngleDeg } })}
                />
                <NumberField
                  label="Góc kết thúc (°)"
                  value={layout.endAngleDeg ?? 160}
                  onChange={(endAngleDeg) => onChange({ layout: { ...layout, endAngleDeg } })}
                />
              </div>
              <p className={styles.fieldHint}>
                0° là hướng sang phải, góc tăng theo chiều kim đồng hồ. Khán đài trước sân khấu
                thường nằm trong khoảng 20°–160°.
              </p>
            </>
          ) : (
            <NumberField
              label="Xoay (°)"
              value={layout.rotationDeg ?? 0}
              onChange={(rotationDeg) => onChange({ layout: { ...layout, rotationDeg } })}
            />
          )}

          <Button variant="secondary" onClick={() => onChange({ layout: undefined })}>
            Để hệ thống tự xếp
          </Button>
        </>
      ) : (
        <>
          <p className={styles.fieldHint}>
            Khu này đang được hệ thống tự xếp xuống dưới sân khấu. Kéo nó trên sơ đồ, hoặc ghim tại
            chỗ rồi gõ Ngang/Dọc.
          </p>
          {onPin ? (
            <Button variant="secondary" onClick={onPin}>
              Ghim tại chỗ này
            </Button>
          ) : null}
        </>
      )}

      {onRemove ? (
        <Button variant="danger-soft" onClick={onRemove}>
          Xoá khu {zone.zoneCode}
        </Button>
      ) : null}
    </div>
  );
}

function IntField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <Input
      label={label}
      type="number"
      step="1"
      min={1}
      value={String(value)}
      onChange={(event) => {
        const next = Math.floor(Number(event.target.value));
        if (Number.isFinite(next) && next >= 1) onChange(next);
      }}
    />
  );
}

function TraceControls({
  trace,
  onChange,
}: {
  trace: TraceImage;
  onChange: (patch: Partial<TraceImage>) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  function choose(file: File) {
    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      const aspect = probe.naturalHeight > 0 ? probe.naturalWidth / probe.naturalHeight : 1;
      onChange({ url, aspect });
    };
    probe.onerror = () => URL.revokeObjectURL(url);
    probe.src = url;
  }

  return (
    <section className={styles.group}>
      <h3 className={styles.groupTitle}>Ảnh nền để đồ theo</h3>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        aria-label="Chọn ảnh sơ đồ làm nền"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) choose(file);
          event.target.value = '';
        }}
      />
      <div className={styles.pair}>
        <Button variant="secondary" onClick={() => inputRef.current?.click()}>
          {trace.url ? 'Đổi ảnh' : 'Chọn ảnh sơ đồ'}
        </Button>
        {trace.url ? (
          <Button variant="secondary" onClick={() => onChange({ url: null })}>
            Bỏ ảnh
          </Button>
        ) : null}
      </div>

      {trace.url ? (
        <>
          <div className={styles.pair}>
            <NumberField label="Trái (x)" value={trace.x} onChange={(x) => onChange({ x })} />
            <NumberField label="Trên (y)" value={trace.y} onChange={(y) => onChange({ y })} />
          </div>
          <div className={styles.pair}>
            <NumberField
              label="Bề ngang ảnh"
              value={trace.width}
              min={1}
              onChange={(width) => width > 0 && onChange({ width })}
            />
            <Input
              label="Độ mờ"
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={String(trace.opacity)}
              onChange={(event) => onChange({ opacity: Number(event.target.value) })}
            />
          </div>
          <p className={styles.fieldHint}>
            Căn ảnh để sân khấu trong ảnh trùng sân khấu của sơ đồ, rồi kéo từng khu đè lên khu
            tương ứng. Ảnh không được tải lên — chỉ toạ độ khu được lưu.
          </p>
        </>
      ) : (
        <p className={styles.fieldHint}>
          Dùng ảnh sơ đồ tĩnh làm nền để đặt khu cho khớp. Ảnh chỉ nằm trên máy bạn.
        </p>
      )}
    </section>
  );
}

function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  onChange: (value: number) => void;
}) {
  return (
    <Input
      label={label}
      type="number"
      step="0.5"
      min={min}
      value={String(value)}
      onChange={(event) => {
        const next = Number(event.target.value);
        // Ô trống cho ra NaN. Bỏ qua thay vì ghi NaN vào bản nháp: NaN đi vào JSON thành `null` và
        // backend từ chối cả bản nháp vì một ô người dùng đang xoá để gõ lại.
        if (!Number.isNaN(next)) onChange(next);
      }}
    />
  );
}

// --- dựng bản nháp ------------------------------------------------------------

/**
 * Bản nháp ban đầu = đúng những gì đã lưu.
 *
 * `layout` và `stage` giữ nguyên `null` khi địa điểm chưa khai — nếu điền sẵn giá trị mặc định thì
 * lần lưu đầu tiên sẽ ghim mọi khu lại, và chúng thôi tự dịch xuống khi ban tổ chức chèn thêm khu
 * phía trên.
 */
function initialDraft(venue: AdminVenue): ConfigureZonesRequest {
  return {
    stage: venue.stage
      ? {
          shape: venue.stage.shape as StageShape,
          x: venue.stage.x,
          y: venue.stage.y,
          width: venue.stage.width,
          height: venue.stage.height,
        }
      : undefined,
    zones: venue.zones.map((zone, index) => ({
      zoneCode: zone.zoneCode,
      name: zone.name,
      kind: zone.kind as 'SEATED' | 'STANDING',
      rowCount: zone.rowCount ?? undefined,
      seatsPerRow: zone.seatsPerRow ?? undefined,
      capacity: zone.capacity ?? undefined,
      sortOrder: index,
      layout: zone.layout
        ? {
            shape: zone.layout.shape as LayoutShape,
            originX: zone.layout.originX,
            originY: zone.layout.originY,
            rotationDeg: zone.layout.rotationDeg ?? undefined,
            innerRadius: zone.layout.innerRadius ?? undefined,
            startAngleDeg: zone.layout.startAngleDeg ?? undefined,
            endAngleDeg: zone.layout.endAngleDeg ?? undefined,
          }
        : undefined,
    })),
  };
}

const round = (value: number) => Math.round(value * 2) / 2;

const centreX = (outline: Array<{ x: number }>) =>
  (Math.min(...outline.map((p) => p.x)) + Math.max(...outline.map((p) => p.x))) / 2;

const centreY = (outline: Array<{ y: number }>) =>
  (Math.min(...outline.map((p) => p.y)) + Math.max(...outline.map((p) => p.y))) / 2;
