'use client';

import {
  floorPlanRect,
  floorPlanViewBox,
  outlinePath,
  type FloorPlan,
  type FloorPlanRect,
  type FloorPlanSeat,
  type FloorPlanZone,
} from '@nexaticket/ts-sdk/floor-plan';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { cx } from '../cx';
import { LINE_HEIGHT, placeZoneLabel, polygonCentroid, shortZoneName } from './zone-label';
import { useFullscreen } from '../hooks/useFullscreen';
import { MapViewerToolbar } from './MapViewerToolbar';
import styles from './seat-map.module.css';

/**
 * Trạng thái một chỗ, đã rút gọn về đúng thứ sơ đồ cần vẽ.
 *
 * Không nhận thẳng `Seat` của inventory: component này cũng chạy ở màn hình xem trước của ban tổ
 * chức, nơi chưa có tồn kho nào và mọi ghế đều là `AVAILABLE`. Nhận một kiểu hẹp hơn thì cả hai
 * nơi dùng được mà không nơi nào phải dựng một `Seat` giả.
 */
export interface SeatMark {
  id: string;
  status: 'AVAILABLE' | 'HELD' | 'RESERVED' | 'SOLD' | 'BLOCKED';
  priceVnd: number;
  ticketTypeName: string | null;
}

export interface SeatMapCanvasProps {
  floorPlan: FloorPlan;
  /** Trạng thái theo `seatCode`. Thiếu một mã nghĩa là chỗ đó chưa dựng tồn kho — vẽ mờ. */
  seatMarks?: Map<string, SeatMark>;
  /** Toạ độ ghế khi mặt bằng không mang sẵn (đường công khai) — lấy từ sơ đồ tồn kho. */
  seatPositions?: Map<string, { x: number; y: number }>;
  selectedSeatCodes?: ReadonlySet<string>;
  onToggleSeat?: (seatCode: string, mark: SeatMark | undefined) => void;
  /** Số chỗ còn trống theo khu, để nhãn khu nói được "còn 120/500" khi chưa phóng to. */
  availableByZone?: Map<string, number>;
  /** Khu người mua đã chọn vé — tô màu nổi để nhìn sơ đồ là biết mình đang lấy chỗ ở đâu. */
  highlightedZones?: ReadonlySet<string>;
  /** Dòng gợi ý dưới sơ đồ khi chưa mở khu nào. Mặc định nói về việc chọn ghế. */
  hint?: string;
  className?: string;
  /** Nhãn cho trình đọc màn hình; bản đồ là hình, nên nó phải tự mô tả được. */
  label?: string;
  /**
   * Giá của khu, ví dụ "từ 350.000đ" — hiện trong tooltip khi rê chuột / đưa con trỏ bàn phím vào
   * khu. KHÔNG in lên sơ đồ: trên sơ đồ chỉ có tên khu, giá đã có ở bảng giá bên cạnh. In cả hai
   * nơi là đọc một con số hai lần, và dòng giá là thứ đầu tiên tràn ra ngoài một dải cung mỏng.
   */
  zoneCaptions?: ReadonlyMap<string, string>;
  /**
   * Bấm (hoặc Enter) vào một khu là CHỌN khu đó, thay vì mở ra xem từng ghế. Trang sự kiện và
   * trang đặt chỗ dùng nó: khách bấm thẳng lên sơ đồ để chọn khu muốn mua.
   */
  onSelectZone?: (zoneCode: string) => void;
  /**
   * Màu nhận diện hạng vé theo mã khu. Có thì nền khu tô theo màu này — cùng màu với chấm màu ở
   * bảng giá và với mô hình 3D, để khách nhìn sơ đồ là dò ra hạng vé. Thiếu thì vẽ trung tính như cũ.
   */
  zoneColors?: ReadonlyMap<string, string>;
  /**
   * Thanh điều khiển kiểu "khung xem": phóng to/thu nhỏ, mức phóng %, vừa khung, đặt lại và toàn
   * màn hình, nổi ở góc trên phải. Tắt thì còn bộ nút +/− cũ ở thanh dưới.
   */
  viewerControls?: boolean;
  /**
   * Ghi chú nhỏ ở thanh dưới, ví dụ "Sơ đồ minh hoạ". Dùng khi hình do hệ thống tự vẽ từ cấu hình
   * khu chứ không phải bản vẽ thật của khán phòng.
   */
  note?: string;
}

/** Cỡ chữ nhãn khu trên màn hình, pixel. Dưới 11px là không đọc được trên điện thoại. */
const LABEL_MIN_PX = 11;
const LABEL_MAX_PX = 20;

/** Kích thước giả định của khung trước khi đo được (lần vẽ đầu, môi trường không có ResizeObserver). */
const DEFAULT_BOX = { width: 720, height: 480 };

/** Bán kính ghế, đơn vị mặt bằng. 0,38 để hai ghế cạnh nhau còn một khe nhìn thấy được. */
const SEAT_RADIUS = 0.38;

/** Phóng to hết cỡ. Quá mức này thì một ghế chiếm nửa màn hình và người dùng lạc mất chỗ mình đứng. */
const MAX_ZOOM = 12;

/**
 * Sơ đồ chỗ ngồi vẽ bằng SVG.
 *
 * <h3>Vì sao không phải một nút cho mỗi ghế</h3>
 *
 * Bản cũ render một `<button>` cho mỗi chỗ. Với nhà hát 300 ghế thì không sao; với sân vận động
 * 20.000 chỗ thì đó là 20.000 node DOM cộng 20.000 listener, và trình duyệt đứng hình vài giây
 * ngay lúc mở bán — đúng lúc không được phép đứng.
 *
 * Ba việc thay thế nó, theo thứ tự quan trọng:
 *
 * <ol>
 *   <li><b>Mức chi tiết theo khu.</b> Chưa chọn khu thì chỉ vẽ đường bao khu — vài chục node cho
 *       cả khán phòng. Ghế chỉ xuất hiện trong khu đang mở. Đây là thứ cắt 20.000 xuống còn vài
 *       trăm, và nó cũng đúng với cách người ta chọn chỗ: chọn khu trước, chọn ghế sau.
 *   <li><b>Cắt theo khung nhìn.</b> Trong một khu đang phóng to, chỉ ghế nằm trong khung mới được
 *       vẽ. Kéo và phóng vẫn mượt vì số node không đổi theo kích thước khu.
 *   <li><b>Một listener duy nhất.</b> Bắt sự kiện ở gốc `<svg>` rồi đọc `data-seat-code` của đích.
 *       Gắn handler lên từng ghế là gắn lại toàn bộ sau mỗi lần trạng thái đổi.
 * </ol>
 *
 * <h3>Toạ độ đến từ đâu</h3>
 *
 * Mặt bằng công khai không mang toạ độ ghế — chúng đã nằm trong sơ đồ tồn kho kèm trạng thái
 * còn/hết. Nên `seatPositions` là đường để nơi dùng đưa toạ độ ấy vào; còn ở màn hình quản trị thì
 * `floorPlan.zones[].seats` đã có sẵn và không cần truyền gì. Hai nguồn, một khoá: `seatCode`.
 */
export function SeatMapCanvas({
  floorPlan,
  seatMarks,
  seatPositions,
  selectedSeatCodes,
  onToggleSeat,
  availableByZone,
  highlightedZones,
  hint,
  className,
  label,
  zoneCaptions,
  onSelectZone,
  zoneColors,
  viewerControls = false,
  note,
}: SeatMapCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(wrapRef);
  const hintText =
    hint ?? (onSelectZone ? 'Bấm vào một khu để chọn' : 'Chọn một khu để xem từng ghế');
  const [focusedZone, setFocusedZone] = useState<string | null>(null);
  const [view, setView] = useState<Rect | null>(null);
  const dragRef = useRef<{ x: number; y: number; view: Rect } | null>(null);
  /** Cú bấm vừa rồi thật ra là một cú kéo: đừng coi nó là chọn khu. */
  const draggedRef = useRef(false);

  /**
   * Con trỏ bàn phím: mã khu khi đang xem toàn cảnh, mã chỗ khi đã mở một khu.
   *
   * MỘT điểm dừng Tab cho cả sơ đồ, rồi di chuyển bên trong bằng mũi tên — đúng mô hình của một
   * lưới. Cách kia là cho mỗi ghế một `tabIndex`, và nó sai ở hai đầu: một khu 2.000 chỗ thành
   * 2.000 điểm dừng Tab, còn thứ tự Tab thì đổi mỗi lần người dùng kéo sơ đồ (chỉ ghế trong khung
   * nhìn có mặt trong DOM).
   */
  const [cursor, setCursor] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  /**
   * Khung toàn cảnh: hợp của `bounds` khai báo với đường bao THẬT của mọi khu và sân khấu.
   *
   * Chỉ tin `bounds` thì một khu vẽ lấn ra ngoài (dữ liệu mặt bằng nhập tay, hay lệch) bị cắt mất
   * một mảng ở mép sơ đồ — đúng lỗi khách đã gặp.
   */
  const fullView = useMemo(() => contentRect(floorPlan), [floorPlan]);

  const current = view ?? fullView;

  /**
   * Kích thước thật của khung SVG trên màn hình. Cần để đổi cỡ chữ từ pixel sang đơn vị mặt bằng:
   * cùng một khán phòng vẽ trên điện thoại 343px và màn hình 1200px phải in chữ cùng cỡ ĐỌC ĐƯỢC,
   * không phải cùng một tỷ lệ so với khán phòng.
   */
  const [box, setBox] = useState(DEFAULT_BOX);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setBox({ width, height });
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  /** Pixel trên một đơn vị mặt bằng — `viewBox` dùng `meet`, nên chiều chật hơn quyết định. */
  const scale = Math.min(box.width / current.width, box.height / current.height);
  // Làm tròn để kéo sơ đồ (không đổi mức phóng) không bắt tính lại vị trí nhãn.
  const unitsPerPx = Math.round((1 / scale) * 1e4) / 1e4;
  const labelMin = LABEL_MIN_PX * unitsPerPx;
  const labelMax = LABEL_MAX_PX * unitsPerPx;

  /** Khu đang rê chuột vào, kèm vị trí con trỏ trong khung (pixel) để đặt tooltip. */
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);

  /**
   * Đang dùng bàn phím hay chuột. Vòng focus chỉ vẽ khi dùng bàn phím: Chrome coi `<svg tabIndex>`
   * được bấm chuột là `:focus-visible`, nên dựa vào nó thì mỗi cú bấm chọn khu lại hiện một khung
   * xanh quanh cả sơ đồ.
   */
  const [keyboard, setKeyboard] = useState(false);
  /** Vừa có cú bấm chuột/chạm — focus đến từ nó chứ không từ phím Tab. */
  const pointerFocusRef = useRef(false);

  const zonesByCode = useMemo(
    () => new Map(floorPlan.zones.map((zone) => [zone.zoneCode, zone])),
    [floorPlan],
  );

  const visibleSeats = useMemo(() => {
    if (!focusedZone) return [];
    const zone = zonesByCode.get(focusedZone);
    if (!zone || zone.kind === 'STANDING') return [];
    return cull(placedSeats(zone, seatPositions), current);
  }, [focusedZone, zonesByCode, seatPositions, current]);

  /**
   * Toàn bộ ghế của khu đang mở, KHÔNG cắt theo khung nhìn.
   *
   * Khác `visibleSeats` ở đúng một điều, và điều đó quan trọng: con trỏ bàn phím phải đi tới được
   * một ghế đang nằm ngoài khung — rồi khung mới dịch theo nó. Dùng danh sách đã cắt thì mũi tên
   * dừng lại ở rìa màn hình và người dùng bàn phím không bao giờ tới được nửa còn lại của khu.
   */
  const zoneSeats = useMemo(() => {
    if (!focusedZone) return [];
    const zone = zonesByCode.get(focusedZone);
    if (!zone || zone.kind === 'STANDING') return [];
    return placedSeats(zone, seatPositions);
  }, [focusedZone, zonesByCode, seatPositions]);

  const openZone = useCallback((zone: FloorPlanZone) => {
    setFocusedZone(zone.zoneCode);
    setView(padded(boundsOf(zone.outline)));
    setCursor(null);
  }, []);

  const reset = useCallback(() => {
    setFocusedZone(null);
    setView(null);
    setCursor(null);
  }, []);

  /** Vừa khung: thấy trọn khán phòng, nhưng giữ nguyên khu đang mở và con trỏ. */
  const fit = useCallback(() => setView(null), []);

  /** Dịch khung để con trỏ nằm trong tầm nhìn. Giữ nguyên mức phóng — chỉ đổi tâm. */
  const revealAt = useCallback((x: number, y: number) => {
    setView((previous) => {
      if (!previous) return previous;
      const margin = SEAT_RADIUS * 4;
      const inside =
        x >= previous.x + margin &&
        x <= previous.x + previous.width - margin &&
        y >= previous.y + margin &&
        y <= previous.y + previous.height - margin;
      if (inside) return previous;
      return { ...previous, x: x - previous.width / 2, y: y - previous.height / 2 };
    });
  }, []);

  /**
   * Di chuyển con trỏ theo một hướng.
   *
   * Chấm điểm bằng khoảng cách theo trục chính cộng ba lần khoảng lệch ngang: không có hệ số ấy thì
   * mũi tên "sang phải" ở một khu hình cung sẽ nhảy sang một ghế chéo tận hàng dưới, vì nó gần hơn
   * theo đường thẳng.
   */
  const moveCursor = useCallback(
    (dx: number, dy: number) => {
      const points: Array<{ key: string; x: number; y: number }> = focusedZone
        ? zoneSeats.map((seat) => ({ key: seat.seatCode, x: seat.x, y: seat.y }))
        : floorPlan.zones.map((zone) => ({ key: zone.zoneCode, ...polygonCentroid(zone.outline) }));

      if (points.length === 0) return;

      const from = points.find((point) => point.key === cursor);
      if (!from) {
        // Chưa có con trỏ: đặt vào điểm gần sân khấu nhất — chỗ người ta nhìn trước tiên.
        const first = [...points].sort((a, b) => a.y - b.y || a.x - b.x)[0];
        if (first) {
          setCursor(first.key);
          revealAt(first.x, first.y);
        }
        return;
      }

      let best: { key: string; x: number; y: number; score: number } | null = null;
      for (const point of points) {
        if (point.key === from.key) continue;
        const alongAxis = (point.x - from.x) * dx + (point.y - from.y) * dy;
        if (alongAxis <= 0) continue;
        const across = Math.abs((point.x - from.x) * dy - (point.y - from.y) * dx);
        const score = alongAxis + across * 3;
        if (!best || score < best.score) best = { ...point, score };
      }

      if (best) {
        setCursor(best.key);
        revealAt(best.x, best.y);
      }
    },
    [focusedZone, zoneSeats, floorPlan.zones, cursor, revealAt],
  );

  // Một handler cho cả sơ đồ. Đích của sự kiện tự nói nó là ghế nào hay khu nào.
  const handleClick = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      if (draggedRef.current) {
        draggedRef.current = false;
        return;
      }
      const target = event.target as SVGElement;
      const seatCode = target.dataset?.seatCode;
      if (seatCode) {
        onToggleSeat?.(seatCode, seatMarks?.get(seatCode));
        return;
      }
      const zoneCode = target.dataset?.zoneCode;
      const zone = zoneCode ? zonesByCode.get(zoneCode) : undefined;
      if (zone && onSelectZone) {
        onSelectZone(zone.zoneCode);
        return;
      }
      if (zone && zone.kind === 'SEATED' && zone.zoneCode !== focusedZone) {
        openZone(zone);
      }
    },
    [onToggleSeat, seatMarks, zonesByCode, focusedZone, openZone, onSelectZone],
  );

  /**
   * Phóng quanh con trỏ, không quanh tâm khung.
   *
   * Phóng quanh tâm làm điểm người dùng đang nhắm trôi ra khỏi màn hình, và họ phải kéo lại sau
   * mỗi nấc lăn chuột.
   */
  const handleWheel = useCallback(
    (event: WheelEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      // Lăn chuột thường là để CUỘN TRANG. Trước đây mọi cú lăn đi ngang qua sơ đồ đều phóng nó —
      // khách cuộn trang thì sơ đồ phóng to thu nhỏ loạn xạ. Chỉ phóng khi giữ Ctrl/⌘, hoặc khi
      // chụm hai ngón trên trackpad (trình duyệt gửi kèm ctrlKey).
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = svg.getBoundingClientRect();
      const factor = event.deltaY > 0 ? 1.15 : 1 / 1.15;

      setView((previous) => {
        const from = previous ?? fullView;
        const width = clampSize(from.width * factor, fullView.width);
        const height = (width / from.width) * from.height;

        const px = (event.clientX - box.left) / box.width;
        const py = (event.clientY - box.top) / box.height;

        return {
          x: from.x + (from.width - width) * px,
          y: from.y + (from.height - height) * py,
          width,
          height,
        };
      });
    },
    [fullView],
  );

  // Gắn trực tiếp, KHÔNG qua `onWheel` của React: React đăng ký wheel ở chế độ passive, nên
  // `preventDefault` không chặn được trình duyệt phóng cả trang khi khách giữ Ctrl.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      setKeyboard(false);
      pointerFocusRef.current = true;
      dragRef.current = { x: event.clientX, y: event.clientY, view: current };
      draggedRef.current = false;
      // KHÔNG bắt con trỏ ở đây. Khung đã bắt con trỏ thì trình duyệt gán cú bấm cho chính khung
      // chứ không cho khu dưới chuột, nên bấm vào khu chẳng chọn được gì. Chỉ bắt khi đã thật sự
      // kéo (xem handlePointerMove).
    },
    [current],
  );

  const handlePointerMove = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    const svg = svgRef.current;
    if (!drag && svg) {
      const zoneCode = (event.target as SVGElement).dataset?.zoneCode;
      const wrapBox = wrapRef.current?.getBoundingClientRect();
      if (zoneCode && wrapBox) {
        setHover({
          code: zoneCode,
          x: event.clientX - wrapBox.left,
          y: event.clientY - wrapBox.top,
        });
      } else {
        setHover(null);
      }
    }
    if (!drag || !svg) return;
    setHover(null);

    const box = svg.getBoundingClientRect();
    // Đổi khoảng dịch của con trỏ (pixel) sang đơn vị mặt bằng: cùng một cú kéo phải dịch sơ đồ
    // đúng bằng nhau ở mọi mức phóng.
    if (
      !draggedRef.current &&
      Math.abs(event.clientX - drag.x) + Math.abs(event.clientY - drag.y) > 5
    ) {
      draggedRef.current = true;
      // Bắt con trỏ để cú kéo không đứt khi chuột đi ra ngoài khung sơ đồ. Không phải môi trường
      // nào cũng có API này (jsdom không có), và mất nó chỉ làm cú kéo kém mượt.
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const dx = ((event.clientX - drag.x) / box.width) * drag.view.width;
    const dy = ((event.clientY - drag.y) / box.height) * drag.view.height;

    setView({ ...drag.view, x: drag.view.x - dx, y: drag.view.y - dy });
  }, []);

  const endDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

  const handlePointerLeave = useCallback(() => {
    dragRef.current = null;
    setHover(null);
  }, []);

  /** Enter/Space: mở khu khi đang xem toàn cảnh, chọn hoặc bỏ chọn ghế khi đã mở khu. */
  const activateCursor = useCallback(() => {
    if (!cursor) return;

    if (!focusedZone) {
      const zone = zonesByCode.get(cursor);
      if (zone && onSelectZone) onSelectZone(zone.zoneCode);
      else if (zone && zone.kind === 'SEATED') openZone(zone);
      return;
    }
    onToggleSeat?.(cursor, seatMarks?.get(cursor));
  }, [cursor, focusedZone, zonesByCode, openZone, onToggleSeat, seatMarks, onSelectZone]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<SVGSVGElement>) => {
      setKeyboard(true);
      const steps: Record<string, [number, number]> = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
      };
      const step = steps[event.key];

      if (step) {
        // Chặn mặc định: mũi tên trong một sơ đồ phải di chuyển con trỏ, không cuộn cả trang.
        event.preventDefault();
        moveCursor(step[0], step[1]);
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        activateCursor();
        return;
      }
      if (event.key === 'Escape' && focusedZone) {
        event.preventDefault();
        reset();
        return;
      }
      // Phím tắt phóng: +/= phóng to, − thu nhỏ, 0 vừa khung.
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomByRef.current(1 / 1.4);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        zoomByRef.current(1.4);
      } else if (event.key === '0') {
        event.preventDefault();
        fit();
      }
    },
    [moveCursor, activateCursor, focusedZone, reset, fit],
  );

  /** Phóng quanh TÂM khung — nút bấm không có vị trí con trỏ để phóng quanh. */
  const zoomBy: (factor: number) => void = useCallback(
    (factor: number) => {
      setView((previous) => {
        const from = previous ?? fullView;
        const width = clampSize(from.width * factor, fullView.width);
        const height = (width / from.width) * from.height;
        return {
          x: from.x + (from.width - width) / 2,
          y: from.y + (from.height - height) / 2,
          width,
          height,
        };
      });
    },
    [fullView],
  );
  // Phím tắt khai báo phía trên `zoomBy`; đọc qua ref để không phải đảo thứ tự hai khối.
  const zoomByRef = useRef(zoomBy);
  zoomByRef.current = zoomBy;

  /**
   * Câu mô tả chỗ con trỏ đang đứng, đọc qua vùng `aria-live`.
   *
   * Không có nó thì người dùng trình đọc màn hình bấm mũi tên mà không nhận được phản hồi nào — với
   * họ sơ đồ im lặng hoàn toàn, và `<title>` trong SVG chỉ đọc được khi trỏ chuột vào.
   */
  const cursorLabel = useMemo(() => {
    if (!cursor) return '';
    if (!focusedZone) {
      const zone = zonesByCode.get(cursor);
      return zone ? zoneTitle(zone, availableByZone?.get(zone.zoneCode)) : '';
    }
    const seat = zoneSeats.find((candidate) => candidate.seatCode === cursor);
    return seat
      ? seatTitle(seat, seatMarks?.get(cursor), selectedSeatCodes?.has(cursor) ?? false)
      : '';
  }, [cursor, focusedZone, zonesByCode, availableByZone, zoneSeats, seatMarks, selectedSeatCodes]);

  // `useId` có thể chứa ký tự không hợp lệ trong `url(#…)`; giữ lại chữ, số, gạch.
  const soldOutPatternId = `nt-sold-out-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  /**
   * Nội dung và vị trí tooltip: theo chuột khi đang rê, theo con trỏ bàn phím khi đang đi bằng mũi
   * tên (đặt ở trọng tâm khu). Chỉ ở toàn cảnh — khi đã mở một khu thì tooltip của từng ghế là
   * `<title>` của ghế.
   */
  const tooltip = useMemo(() => {
    if (focusedZone) return null;
    let code: string | null = null;
    let x = 0;
    let y = 0;
    if (hover) {
      ({ code, x, y } = hover);
    } else if (cursor) {
      const zone = zonesByCode.get(cursor);
      const svg = svgRef.current;
      const wrap = wrapRef.current;
      if (zone && svg && wrap) {
        const c = polygonCentroid(zone.outline);
        const svgBox = svg.getBoundingClientRect();
        const wrapBox = wrap.getBoundingClientRect();
        const s = Math.min(svgBox.width / current.width, svgBox.height / current.height);
        const offX = (svgBox.width - current.width * s) / 2;
        const offY = (svgBox.height - current.height * s) / 2;
        code = cursor;
        x = svgBox.left - wrapBox.left + offX + (c.x - current.x) * s;
        y = svgBox.top - wrapBox.top + offY + (c.y - current.y) * s;
      }
    }
    const zone = code ? zonesByCode.get(code) : undefined;
    if (!zone) return null;

    const lines: string[] = [];
    const caption = zoneCaptions?.get(zone.zoneCode);
    if (caption) lines.push(caption);
    const available = availableByZone?.get(zone.zoneCode);
    const unit = zone.kind === 'STANDING' ? 'chỗ đứng' : 'ghế';
    if (available !== undefined) {
      lines.push(available > 0 ? `Còn ${available}/${zone.seatCount} ${unit}` : 'Hết vé');
    } else {
      lines.push(`${zone.seatCount} ${unit}`);
    }
    if (highlightedZones?.has(zone.zoneCode)) lines.push('Đang chọn');
    const wrapWidth = wrapRef.current?.clientWidth ?? 0;
    return {
      name: zone.name,
      lines,
      color: zoneColors?.get(zone.zoneCode),
      x,
      y,
      // Gần mép phải thì mở tooltip sang trái, để không tràn khỏi khung.
      flip: wrapWidth > 0 && x > wrapWidth - 200,
    };
  }, [
    focusedZone,
    hover,
    cursor,
    zonesByCode,
    current,
    zoneCaptions,
    availableByZone,
    highlightedZones,
    zoneColors,
  ]);

  return (
    <div ref={wrapRef} className={cx(styles.wrap, className)}>
      {viewerControls ? (
        // Dải riêng phía trên sơ đồ, không nổi đè lên nó: trên điện thoại thanh nổi che mất sân
        // khấu và hai khu đầu.
        <div className={styles.topbar}>
          <MapViewerToolbar
            className={styles.viewerToolbar}
            zoomPercent={Math.round((fullView.width / current.width) * 100)}
            canZoomIn={current.width > fullView.width / MAX_ZOOM + 1e-9}
            canZoomOut={current.width < fullView.width - 1e-9}
            onZoomIn={() => zoomBy(1 / 1.4)}
            onZoomOut={() => zoomBy(1.4)}
            onFit={fit}
            canFit={view !== null}
            onReset={reset}
            canReset={view !== null || focusedZone !== null}
            onToggleFullscreen={fullscreen.supported ? fullscreen.toggle : undefined}
            fullscreen={fullscreen.active}
          />
        </div>
      ) : null}
      <svg
        ref={svgRef}
        className={styles.canvas}
        data-keyboard={keyboard ? 'true' : undefined}
        // Khung mang đúng tỷ lệ của khán phòng, nên ở mức mặc định sơ đồ lấp kín bề ngang mà không
        // chừa hai dải trống trên dưới; trần/sàn chiều cao nằm trong CSS.
        style={{ aspectRatio: `${fullView.width} / ${fullView.height}` }}
        viewBox={floorPlanViewBox(current)}
        role="group"
        aria-label={label ?? `Sơ đồ chỗ ${floorPlan.venueName}`}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={handlePointerLeave}
        onFocus={() => {
          setKeyboard(!pointerFocusRef.current);
          pointerFocusRef.current = false;
        }}
        onBlur={() => {
          setHover(null);
          pointerFocusRef.current = false;
        }}
      >
        <defs>
          {/* Sọc chéo cho khu hết vé: trạng thái phải đọc được cả khi không phân biệt được màu. */}
          <pattern
            id={soldOutPatternId}
            width={0.8}
            height={0.8}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1={0} y1={0} x2={0} y2={0.8} className={styles.soldOutStripe} />
          </pattern>
        </defs>

        <Stage floorPlan={floorPlan} maxSize={labelMax * 0.8} />

        {floorPlan.zones.map((zone) => (
          <Zone
            key={zone.zoneCode}
            zone={zone}
            focused={zone.zoneCode === focusedZone}
            dimmed={focusedZone !== null && zone.zoneCode !== focusedZone}
            available={availableByZone?.get(zone.zoneCode)}
            showLabel={!focusedZone || zone.zoneCode === focusedZone}
            highlighted={highlightedZones?.has(zone.zoneCode) ?? false}
            labelMin={labelMin}
            labelMax={labelMax}
            cursored={!focusedZone && zone.zoneCode === cursor}
            hovered={hover?.code === zone.zoneCode}
            color={zoneColors?.get(zone.zoneCode)}
            soldOutFill={`url(#${soldOutPatternId})`}
          />
        ))}

        {visibleSeats.map((seat) => {
          const mark = seatMarks?.get(seat.seatCode);
          const selected = selectedSeatCodes?.has(seat.seatCode) ?? false;
          return (
            <g key={seat.seatCode}>
              <circle
                data-seat-code={seat.seatCode}
                className={cx(
                  styles.seat,
                  styles[seatTone(mark, selected)],
                  seat.seatCode === cursor && styles.seatCursor,
                )}
                cx={seat.x}
                cy={seat.y}
                r={SEAT_RADIUS}
              >
                <title>{seatTitle(seat, mark, selected)}</title>
              </circle>

              {/*
                Dấu tích trên ghế đã chọn — mã hoá THỨ HAI, không phải trang trí.

                Đo được: "còn trống" (#3fae74) và "ghế của tôi" (#f4796b) chỉ cách nhau ΔE 6,5 với
                người mù màu đỏ-lục. Ở mức đó màu một mình không đủ, và đây đúng là hai trạng thái
                quan trọng nhất của cả luồng mua. Chỉ vẽ cho ghế ĐÃ CHỌN, nên số node thêm vào bị
                chặn bởi trần mua vé chứ không tăng theo số ghế của khu.
              */}
              {selected ? (
                <path
                  className={styles.seatCheck}
                  pointerEvents="none"
                  d={`M ${seat.x - 0.17} ${seat.y} L ${seat.x - 0.04} ${seat.y + 0.13} L ${seat.x + 0.18} ${seat.y - 0.13}`}
                />
              ) : null}
            </g>
          );
        })}
      </svg>

      {tooltip ? (
        <div
          className={styles.tooltip}
          role="tooltip"
          style={{ left: tooltip.x, top: tooltip.y }}
          data-flip={tooltip.flip ? 'true' : undefined}
        >
          <span className={styles.tooltipTitle}>
            {tooltip.color ? (
              <span
                className={styles.tooltipSwatch}
                style={{ background: tooltip.color }}
                aria-hidden="true"
              />
            ) : null}
            {tooltip.name}
          </span>
          {tooltip.lines.map((line) => (
            <span key={line} className={styles.tooltipLine}>
              {line}
            </span>
          ))}
        </div>
      ) : null}

      <div className={styles.controls}>
        {focusedZone ? (
          <button type="button" className={styles.control} onClick={reset}>
            Xem toàn cảnh
          </button>
        ) : (
          <p className={styles.hint}>{hintText}</p>
        )}

        {/*
          Nút phóng, không chỉ lăn chuột. Lăn chuột là đường duy nhất trước đây, và nó bỏ rơi hai
          nhóm: người dùng bàn phím, và người dùng cảm ứng — kéo một ngón đã dành cho việc di chuyển
          sơ đồ, nên không còn cử chỉ nào cho phóng.
        */}
        {viewerControls ? null : (
          <div className={styles.zoomGroup}>
            <button
              type="button"
              className={styles.control}
              onClick={() => zoomBy(1 / 1.4)}
              aria-label="Phóng to sơ đồ"
            >
              +
            </button>
            <button
              type="button"
              className={styles.control}
              onClick={() => zoomBy(1.4)}
              aria-label="Thu nhỏ sơ đồ"
            >
              −
            </button>
          </div>
        )}

        <p className={styles.keyHint}>
          {note ? <span className={styles.note}>{note}.</span> : null}
          {/* Gợi ý chuột/bàn phím: ẩn trên màn hình cảm ứng, nơi nó không áp dụng được. */}
          <span className={styles.keys}>
            {' '}
            Giữ Ctrl (⌘ trên Mac) + lăn chuột để phóng. Bàn phím: Tab vào sơ đồ, mũi tên để đi,
            Enter để chọn, +/− để phóng, 0 để vừa khung
            {focusedZone ? ', Esc để xem toàn cảnh' : ''}.
          </span>
        </p>
      </div>

      {/*
        Vùng đọc trực tiếp cho con trỏ bàn phím. `<title>` trong SVG chỉ đọc được khi TRỎ CHUỘT vào,
        nên không có khối này thì người dùng trình đọc màn hình bấm mũi tên và nhận lại sự im lặng.
      */}
      <p className={styles.live} role="status" aria-live="polite">
        {cursorLabel}
      </p>
    </div>
  );
}

// --- phần vẽ ---------------------------------------------------------------

function Stage({ floorPlan, maxSize }: { floorPlan: FloorPlan; maxSize: number }) {
  const { stage } = floorPlan;
  // Chữ "SÂN KHẤU" vừa trong hình sân khấu (8 ký tự giãn rộng ≈ 9 cỡ chữ), và không to hơn nhãn
  // khu — trước đây cỡ cố định theo đơn vị mặt bằng nên phình to trên màn hình rộng.
  const fontSize = Math.min(maxSize, stage.height * 0.45, stage.width / 9);

  if (stage.shape === 'CIRCLE') {
    return (
      <g className={styles.stage}>
        <circle cx={stage.x} cy={stage.y} r={stage.width / 2} />
        <text x={stage.x} y={stage.y} className={styles.stageLabel} style={{ fontSize }}>
          SÂN KHẤU
        </text>
      </g>
    );
  }

  // THRUST vẽ như hộp bo tròn mạnh ở cạnh hướng về khán giả — nó là sân khấu nhô ra giữa khán đài,
  // và chi tiết ấy là thứ cho khách biết mình đang ngồi ở cánh hay ở chính diện.
  const radius = stage.shape === 'THRUST' ? Math.min(stage.width, stage.height) / 2 : 0.6;

  return (
    <g className={styles.stage}>
      <rect
        x={stage.x - stage.width / 2}
        y={stage.y - stage.height / 2}
        width={stage.width}
        height={stage.height}
        rx={radius}
      />
      <text x={stage.x} y={stage.y} className={styles.stageLabel} style={{ fontSize }}>
        SÂN KHẤU
      </text>
    </g>
  );
}

function Zone({
  zone,
  focused,
  dimmed,
  available,
  showLabel,
  highlighted,
  labelMin,
  labelMax,
  cursored,
  hovered,
  color,
  soldOutFill,
}: {
  /** Màu hạng vé của khu; thiếu thì nền trung tính. */
  color?: string;
  zone: FloorPlanZone;
  focused: boolean;
  dimmed: boolean;
  available: number | undefined;
  showLabel: boolean;
  highlighted: boolean;
  /** Cỡ chữ nhỏ nhất / lớn nhất, đơn vị mặt bằng (đã đổi từ pixel theo mức phóng hiện tại). */
  labelMin: number;
  labelMax: number;
  /** Con trỏ bàn phím đang đứng ở khu này — vẽ vòng đánh dấu, KHÔNG đổi màu nền khu. */
  cursored: boolean;
  hovered: boolean;
  /** `url(#…)` của mẫu sọc hết vé. */
  soldOutFill: string;
}) {
  const soldOut = available === 0;
  // Trạng thái nói bằng CHỮ trên nhãn, không chỉ bằng màu: dấu ✓ cho khu đang chọn, dòng "Hết vé"
  // cho khu đã bán hết.
  const mark = highlighted ? '✓ ' : '';
  const placement = useMemo(() => {
    if (!showLabel) return null;
    const extra = soldOut ? ['Hết vé'] : [];
    const full = placeZoneLabel(zone.outline, mark + zone.name, labelMin, labelMax, extra);
    if (full) return full;
    // Tên đầy đủ không vừa ở cỡ đọc được: thử tên rút gọn ("Khu A (gần sân khấu)" → "A"). Tên
    // đầy đủ vẫn ở tooltip, bảng giá và `<title>` cho trình đọc màn hình.
    const short = shortZoneName(zone.name);
    // Một hai ký tự đậm thì 9px vẫn đọc được, nên tên rút gọn được xuống thấp hơn sàn chung.
    return short
      ? placeZoneLabel(zone.outline, mark + short, labelMin * (9 / LABEL_MIN_PX), labelMax, extra)
      : null;
  }, [showLabel, soldOut, zone.outline, zone.name, mark, labelMin, labelMax]);

  const d = outlinePath(zone.outline);
  return (
    <g className={cx(styles.zone, dimmed && styles.zoneDimmed)}>
      <path
        data-zone-code={zone.zoneCode}
        d={d}
        style={color ? ({ '--zone-color': color } as CSSProperties) : undefined}
        className={cx(
          styles.zoneShape,
          zone.kind === 'STANDING' && styles.zoneStanding,
          color && styles.zoneTinted,
          soldOut && styles.zoneSoldOut,
          highlighted && !focused && styles.zoneHighlighted,
          hovered && !focused && styles.zoneHovered,
          focused && styles.zoneFocused,
          cursored && styles.zoneCursor,
        )}
      >
        <title>{zoneTitle(zone, available)}</title>
      </path>

      {soldOut ? <path d={d} fill={soldOutFill} pointerEvents="none" /> : null}

      {/*
        Chỉ tên khu. Vị trí và cỡ chữ tính theo hình thật của khu (xem zone-label.ts); khu quá nhỏ
        để in chữ ở cỡ đọc được thì không in — tên vẫn có ở tooltip và bảng giá.
      */}
      {placement ? (
        <text
          x={placement.x}
          y={placement.y - ((placement.lines.length - 1) * LINE_HEIGHT * placement.size) / 2}
          className={cx(
            styles.zoneLabel,
            color && styles.zoneLabelOnTint,
            highlighted && styles.zoneLabelHighlighted,
          )}
          style={{ fontSize: placement.size }}
          pointerEvents="none"
          aria-hidden="true"
        >
          {placement.lines.map((line, index) => (
            <tspan
              key={index}
              x={placement.x}
              dy={index === 0 ? 0 : LINE_HEIGHT * placement.size}
              className={line === 'Hết vé' && index > 0 ? styles.zoneCount : undefined}
            >
              {line}
            </tspan>
          ))}
        </text>
      ) : null}
    </g>
  );
}

// --- hình học --------------------------------------------------------------

type Rect = FloorPlanRect;

type PlacedSeat = FloorPlanSeat;

function boundsOf(outline: Array<{ x: number; y: number }>): Rect {
  const xs = outline.map((p) => p.x);
  const ys = outline.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

/** Hợp của `bounds` khai báo, sân khấu và đường bao mọi khu, nới thêm một lề. */
function contentRect(floorPlan: FloorPlan): Rect {
  const declared = floorPlanRect(floorPlan.bounds);
  const { stage } = floorPlan;
  const points = [
    ...floorPlan.zones.flatMap((zone) => zone.outline),
    { x: stage.x - stage.width / 2, y: stage.y - stage.height / 2 },
    { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 },
  ];
  if (points.length === 0) return declared;

  const drawn = padded(boundsOf(points));
  const minX = Math.min(declared.x, drawn.x);
  const minY = Math.min(declared.y, drawn.y);
  const maxX = Math.max(declared.x + declared.width, drawn.x + drawn.width);
  const maxY = Math.max(declared.y + declared.height, drawn.y + drawn.height);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Nới quanh một khu để nó không dính sát mép khung nhìn. */
function padded(rect: Rect): Rect {
  const pad = Math.max(rect.width, rect.height) * 0.08 + 1;
  return {
    x: rect.x - pad,
    y: rect.y - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  };
}

/**
 * Toạ độ ghế: ưu tiên bản mặt bằng mang sẵn, rơi về bản do nơi dùng đưa vào.
 *
 * Ghế không có toạ độ ở cả hai nguồn thì **bỏ qua**, không vẽ ở (0,0): một đống ghế chồng lên nhau
 * ở góc sơ đồ trông như một lỗi hiển thị, còn thiếu vài ghế thì nhìn ra ngay là thiếu dữ liệu.
 */
function placedSeats(
  zone: FloorPlanZone,
  positions: Map<string, { x: number; y: number }> | undefined,
): PlacedSeat[] {
  if (zone.seats.length > 0) return zone.seats;
  if (!positions) return [];

  const placed: PlacedSeat[] = [];
  for (const [seatCode, at] of positions) {
    if (seatCode.startsWith(`${zone.zoneCode}-`)) {
      placed.push({ seatCode, row: 0, seat: 0, x: at.x, y: at.y });
    }
  }
  return placed;
}

/** Nới một bán kính ghế mỗi phía để ghế nửa trong nửa ngoài khung không biến mất đột ngột. */
function cull(seats: PlacedSeat[], view: Rect): PlacedSeat[] {
  const left = view.x - SEAT_RADIUS;
  const top = view.y - SEAT_RADIUS;
  const right = view.x + view.width + SEAT_RADIUS;
  const bottom = view.y + view.height + SEAT_RADIUS;

  return seats.filter(
    (seat) => seat.x >= left && seat.x <= right && seat.y >= top && seat.y <= bottom,
  );
}

function clampSize(width: number, fullWidth: number): number {
  return Math.min(fullWidth, Math.max(fullWidth / MAX_ZOOM, width));
}

// --- nhãn ------------------------------------------------------------------

function seatTone(mark: SeatMark | undefined, selected: boolean) {
  if (selected) return 'seatMine' as const;
  if (!mark) return 'seatUnknown' as const;
  switch (mark.status) {
    case 'AVAILABLE':
      return 'seatAvailable' as const;
    case 'HELD':
      return 'seatHeld' as const;
    case 'RESERVED':
      return 'seatReserved' as const;
    case 'SOLD':
      return 'seatSold' as const;
    default:
      return 'seatBlocked' as const;
  }
}

function seatTitle(seat: PlacedSeat, mark: SeatMark | undefined, selected: boolean) {
  const where = seat.row > 0 ? `Hàng ${seat.row}, ghế ${seat.seat}` : seat.seatCode;
  if (selected) return `${where} — đang chọn`;
  if (!mark) return `${where} — chưa mở bán`;
  if (mark.status !== 'AVAILABLE') return `${where} — không còn trống`;
  return `${where} — ${mark.ticketTypeName ?? 'vé'}`;
}

function zoneTitle(zone: FloorPlanZone, available: number | undefined) {
  const size = zone.kind === 'STANDING' ? `${zone.seatCount} chỗ đứng` : `${zone.seatCount} ghế`;
  return available === undefined
    ? `${zone.name} — ${size}`
    : `${zone.name} — còn ${available}/${zone.seatCount}`;
}
