'use client';

import { formatVnd, useFullscreen } from '@nexaticket/ui';
import dynamic from 'next/dynamic';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { getVenueEvent3D } from './events';
import { categoryOf } from './geometry';
import type { VenueEvent3D } from './types';
import styles from './venue-3d.module.css';

/**
 * `ssr: false` — WebGL không có trên server, và `three` chỉ nên tải khi khung này thật sự hiện ra.
 * Mọi thứ nhập `three` nằm sau lời gọi này; tệp này và thẻ thông tin thì không.
 */
const Venue3DScene = dynamic(() => import('./Venue3DScene'), {
  ssr: false,
  loading: () => <p className={styles.status}>Đang dựng mô hình 3D…</p>,
});

export interface Venue3DViewerProps {
  /** Khoá của một mô hình dựng tay trong `events/` — đổi là đổi cả khán phòng. */
  eventId?: string;
  /**
   * Mô hình truyền thẳng vào, được ưu tiên hơn `eventId`. Đây là đường của màn chọn vé: mô hình
   * dựng từ mặt bằng thật của suất diễn (`venueFromFloorPlan`) chứ không nằm sẵn trong `events/`.
   */
  venue?: VenueEvent3D | null;
  /** Mã khu đang ngồi thử; `null` là nhìn toàn cảnh. */
  selectedZone: string | null;
  /** Người dùng bấm một khu ngay trên khung 3D, hoặc bấm "Toàn cảnh" (`null`). */
  onSelectZone?: (zoneId: string | null) => void;
}

/**
 * Lỗi bên trong khung 3D (không tạo được ngữ cảnh WebGL, tải thư viện thất bại, driver đồ hoạ
 * hỏng giữa chừng) dừng lại ở đây: khung đổi thành một dòng thông báo, phần còn lại của trang sự
 * kiện — bảng giá, nút mua — vẫn chạy.
 */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (this.state.failed) {
      return (
        <p className={styles.status} role="alert">
          Không dựng được mô hình 3D trên thiết bị này. Bạn vẫn xem sơ đồ và chọn vé bình thường.
        </p>
      );
    }
    return this.props.children;
  }
}

/**
 * Khung nhìn 3D từ vị trí vé.
 *
 * Không giữ trạng thái "đang ở khu nào" — nó nhận `selectedZone` và báo ngược qua `onSelectZone`,
 * nên màn hình chứa nó vẫn là chủ của lựa chọn.
 *
 * Thanh điều khiển ở góc trên bên phải, tên khu ở góc trên bên trái, hướng dẫn ở mép dưới — ba
 * góc khác nhau nên không đè lên nhau ở khung nào. Trên màn cảm ứng không có Ctrl + cuộn, nên câu
 * hướng dẫn đổi theo loại con trỏ.
 */
export function Venue3DViewer({
  eventId,
  venue: given,
  selectedZone,
  onSelectZone,
}: Venue3DViewerProps) {
  const venue = given ?? (eventId ? getVenueEvent3D(eventId) : null);
  const frame = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(frame);
  const [lightbox, setLightbox] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [command, setCommand] = useState<{ seq: number; kind: 'in' | 'out' | 'fit' } | null>(
    null,
  );
  const [active, setActive] = useState(true);
  const send = (kind: 'in' | 'out' | 'fit') =>
    setCommand((previous) => ({ seq: (previous?.seq ?? 0) + 1, kind }));

  // Ngừng vẽ liên tục khi không ai nhìn: khung cuộn khỏi màn hình hoặc tab bị ẩn. Cảnh có đèn
  // quét nên mặc định vẽ 60 khung/giây — để nó chạy ngầm là đốt pin điện thoại của khách.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let onScreen = true;
    const update = () => setActive(onScreen && document.visibilityState === 'visible');
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      update();
    });
    observer.observe(element);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  // Lightbox CSS cho trình duyệt không có Fullscreen API (Safari trên iPhone): khoá cuộn trang.
  useEffect(() => {
    if (!lightbox) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, [lightbox]);

  if (!venue) {
    return <p className={styles.status}>Sự kiện này chưa có mô hình 3D.</p>;
  }

  const labelZone = venue.zones.find((zone) => zone.id === (hoveredId ?? selectedZone)) ?? null;
  const labelCategory = labelZone ? categoryOf(venue, labelZone) : null;
  const label = labelZone
    ? `${hoveredId ? '' : 'Đang xem từ: '}${labelZone.name}${
        labelCategory ? ` · ${formatVnd(labelCategory.priceVnd)}` : ''
      }`
    : venue.venueName;
  const expanded = fullscreen.active || lightbox;

  return (
    <div
      ref={frame}
      className={styles.viewer}
      data-expanded={expanded ? 'true' : undefined}
      data-lightbox={lightbox ? 'true' : undefined}
      role="group"
      aria-label={`Mô hình 3D ${venue.venueName}`}
    >
      <SceneBoundary>
        <Venue3DScene
          venue={venue}
          selectedZoneId={selectedZone}
          resetSignal={resetSignal}
          command={command}
          active={active}
          onSelectZone={onSelectZone}
          onHoverZone={setHoveredId}
        />
      </SceneBoundary>

      <p className={styles.badge} aria-live="polite">
        {label}
      </p>

      <div className={styles.controls} role="toolbar" aria-label="Điều khiển mô hình 3D">
        {selectedZone ? (
          <button type="button" className={styles.control} onClick={() => onSelectZone?.(null)}>
            Toàn cảnh
          </button>
        ) : null}
        <button
          type="button"
          className={styles.iconControl}
          onClick={() => send('out')}
          aria-label={selectedZone ? 'Thu hẹp góc nhìn' : 'Lùi camera ra xa'}
          title="Thu nhỏ"
        >
          −
        </button>
        <button
          type="button"
          className={styles.iconControl}
          onClick={() => send('in')}
          aria-label={selectedZone ? 'Phóng như ống nhòm' : 'Đưa camera lại gần'}
          title="Phóng to"
        >
          +
        </button>
        {selectedZone ? null : (
          <button
            type="button"
            className={styles.control}
            onClick={() => send('fit')}
            aria-label="Vừa khung, xem trọn khán phòng"
            title="Vừa khung"
          >
            Vừa khung
          </button>
        )}
        <button
          type="button"
          className={styles.control}
          onClick={() => setResetSignal((value) => value + 1)}
          aria-label={selectedZone ? 'Nhìn thẳng về sân khấu' : 'Đặt lại góc nhìn ban đầu'}
        >
          {selectedZone ? 'Nhìn về sân khấu' : 'Đặt lại'}
        </button>
        <button
          type="button"
          className={styles.iconControl}
          onClick={() => {
            if (fullscreen.supported) fullscreen.toggle();
            else setLightbox((open) => !open);
          }}
          aria-label={expanded ? 'Thoát toàn màn hình' : 'Xem toàn màn hình'}
          aria-pressed={expanded}
          title={expanded ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
        >
          {expanded ? '✕' : '⛶'}
        </button>
      </div>

      <p className={styles.hint}>
        <span className={styles.hintPointer}>
          {selectedZone
            ? 'Kéo để nhìn quanh · Ctrl (⌘) + cuộn để phóng'
            : 'Bấm một khu để xem minh hoạ góc nhìn · kéo để xoay · Ctrl (⌘) + cuộn để lại gần'}
        </span>
        <span className={styles.hintTouch}>
          {selectedZone
            ? 'Vuốt ngang để nhìn quanh · chụm để phóng'
            : 'Chạm một khu để xem góc nhìn · vuốt ngang để xoay · chụm để phóng'}
        </span>
      </p>
    </div>
  );
}
