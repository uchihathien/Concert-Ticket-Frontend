'use client';

import { formatVnd } from '@nexaticket/ui';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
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
  loading: () => <p className={styles.status}>Đang dựng sân khấu 3D…</p>,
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
 * Khung nhìn 3D từ vị trí vé.
 *
 * Không giữ trạng thái "đang ở khu nào" — nó nhận `selectedZone` và báo ngược qua `onSelectZone`,
 * nên màn hình chứa nó (trang demo hôm nay, màn chọn vé sau này) vẫn là chủ của lựa chọn.
 */
export function Venue3DViewer({
  eventId,
  venue: given,
  selectedZone,
  onSelectZone,
}: Venue3DViewerProps) {
  const venue = given ?? (eventId ? getVenueEvent3D(eventId) : null);
  const frame = useRef<HTMLDivElement>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [active, setActive] = useState(true);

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

  if (!venue) {
    return <p className={styles.status}>Sự kiện này chưa có mô hình 3D.</p>;
  }

  const labelZone = venue.zones.find((zone) => zone.id === (hoveredId ?? selectedZone)) ?? null;
  const labelCategory = labelZone ? categoryOf(venue, labelZone) : null;
  const label = labelZone
    ? `${hoveredId ? '' : 'Đang ngồi thử: '}${labelZone.name}${
        labelCategory ? ` · ${labelCategory.name} · ${formatVnd(labelCategory.priceVnd)}` : ''
      }`
    : venue.venueName;

  return (
    <div
      ref={frame}
      className={styles.viewer}
      role="group"
      aria-label={`Mô hình 3D ${venue.venueName}`}
    >
      <Venue3DScene
        venue={venue}
        selectedZoneId={selectedZone}
        resetSignal={resetSignal}
        active={active}
        onSelectZone={onSelectZone}
        onHoverZone={setHoveredId}
      />

      <p className={styles.badge} aria-live="polite">
        {label}
      </p>

      <div className={styles.controls}>
        {selectedZone ? (
          <button type="button" className={styles.control} onClick={() => onSelectZone?.(null)}>
            Toàn cảnh
          </button>
        ) : null}
        <button
          type="button"
          className={styles.control}
          onClick={() => setResetSignal((value) => value + 1)}
        >
          {selectedZone ? 'Nhìn về sân khấu' : 'Đặt lại góc nhìn'}
        </button>
      </div>

      <p className={styles.hint}>
        {selectedZone
          ? 'Kéo để nhìn quanh · Ctrl (⌘) + cuộn để phóng như ống nhòm'
          : 'Bấm vào một khu để ngồi thử · kéo để xoay sân · Ctrl (⌘) + cuộn để lại gần'}
      </p>
    </div>
  );
}
