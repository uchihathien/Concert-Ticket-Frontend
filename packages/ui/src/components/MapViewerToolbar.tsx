'use client';

import { cx } from '../cx';
import styles from './map-viewer-toolbar.module.css';

export interface MapViewerToolbarProps {
  /** Mức phóng hiện tại, 100 = vừa khung. */
  zoomPercent: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Đặt lại toàn bộ góc nhìn: mức phóng về vừa khung và bỏ khu đang mở (nếu có). */
  onReset: () => void;
  canZoomIn?: boolean;
  canZoomOut?: boolean;
  /**
   * Vừa khung: thấy trọn sơ đồ, giữ nguyên mọi thứ khác (khu đang mở, con trỏ). Không truyền thì
   * không có nút — với ảnh tĩnh "vừa khung" và "đặt lại" là một.
   */
  onFit?: () => void;
  /** `false` khi đã vừa khung sẵn — nút mờ đi để khách biết bấm không đổi gì. */
  canFit?: boolean;
  canReset?: boolean;
  /** Không truyền thì không có nút toàn màn hình (trình duyệt không hỗ trợ). */
  onToggleFullscreen?: () => void;
  fullscreen?: boolean;
  className?: string;
}

/**
 * Thanh phóng to / thu nhỏ / vừa khung / đặt lại / toàn màn hình dùng chung cho mọi khung xem sơ đồ.
 *
 * Một component cho cả sơ đồ SVG hệ thống tự vẽ lẫn ảnh sơ đồ ban tổ chức tải lên, để khách gặp
 * đúng một bộ nút ở cùng một chỗ dù sự kiện dùng loại sơ đồ nào.
 *
 * Ba nhóm, ngăn bằng vạch: phóng (−, %, +), khung nhìn (vừa khung, đặt lại), toàn màn hình. Ô %
 * chỉ để đọc — trước đây nó cũng là nút đặt lại, trùng với nút đặt lại ngay bên cạnh.
 *
 * Nút có `aria-label` đầy đủ và `title` (hiện khi rê chuột) vì nhãn nhìn thấy chỉ là biểu tượng.
 */
export function MapViewerToolbar({
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onReset,
  canZoomIn = true,
  canZoomOut = true,
  onFit,
  canFit = true,
  canReset = true,
  onToggleFullscreen,
  fullscreen = false,
  className,
}: MapViewerToolbarProps) {
  return (
    <div className={cx(styles.toolbar, className)} role="toolbar" aria-label="Điều khiển sơ đồ">
      <button
        type="button"
        className={styles.button}
        onClick={onZoomOut}
        disabled={!canZoomOut}
        aria-label="Thu nhỏ sơ đồ"
        title="Thu nhỏ (−)"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="9" cy="9" r="6" />
          <path d="M6 9h6M13.5 13.5 17 17" />
        </svg>
      </button>
      <span className={styles.percent} role="status" aria-label={`Mức phóng ${zoomPercent}%`}>
        {zoomPercent}%
      </span>
      <button
        type="button"
        className={styles.button}
        onClick={onZoomIn}
        disabled={!canZoomIn}
        aria-label="Phóng to sơ đồ"
        title="Phóng to (+)"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="9" cy="9" r="6" />
          <path d="M6 9h6M9 6v6M13.5 13.5 17 17" />
        </svg>
      </button>

      <span className={styles.divider} aria-hidden="true" />

      {onFit ? (
        <button
          type="button"
          className={styles.button}
          onClick={onFit}
          disabled={!canFit}
          aria-label="Vừa khung, xem trọn sơ đồ"
          title="Vừa khung (0)"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" />
            <rect x="7" y="7" width="6" height="6" rx="1" />
          </svg>
        </button>
      ) : null}
      <button
        type="button"
        className={styles.button}
        onClick={onReset}
        disabled={!canReset}
        aria-label="Đặt lại góc nhìn sơ đồ"
        title="Đặt lại"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 10a6 6 0 1 0 1.8-4.3M4 3.5v3.2h3.2" />
        </svg>
      </button>

      {onToggleFullscreen ? (
        <>
          <span className={styles.divider} aria-hidden="true" />
          <button
            type="button"
            className={styles.button}
            onClick={onToggleFullscreen}
            aria-label={fullscreen ? 'Thoát toàn màn hình' : 'Xem sơ đồ toàn màn hình'}
            aria-pressed={fullscreen}
            title={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              {fullscreen ? (
                <path d="M8 3v5H3M12 3v5h5M8 17v-5H3M12 17v-5h5" />
              ) : (
                <path d="M3 8V3h5M17 8V3h-5M3 12v5h5M17 12v5h-5" />
              )}
            </svg>
          </button>
        </>
      ) : null}
    </div>
  );
}
