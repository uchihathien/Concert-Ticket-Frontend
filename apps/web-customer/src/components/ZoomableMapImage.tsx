'use client';

import { MapViewerToolbar, useFullscreen } from '@nexaticket/ui';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import styles from './zoomable-map-image.module.css';

const MAX_ZOOM = 5;
const STEP = 1.4;
/** Hai lần chạm cách nhau dưới chừng này mili giây (và gần nhau) là chạm đúp. */
const DOUBLE_TAP_MS = 300;

type LoadState = 'loading' | 'ready' | 'error';

/**
 * Ảnh sơ đồ ban tổ chức tải lên, xem được ở nhiều mức phóng.
 *
 * <h3>Khung ôm sát ảnh</h3>
 *
 * Khung lấy đúng tỷ lệ của ảnh (đọc từ `naturalWidth/Height` khi ảnh tải xong) rồi co theo trần
 * chiều cao, nên ảnh ngang, dọc hay vuông đều hiện trọn, không kéo giãn, không cắt (`contain`).
 * Tỷ lệ được báo lên qua `onRatio` để nơi chứa chia cột cho hợp: ảnh dọc cần cột rộng hơn để chữ
 * trên ảnh còn đọc được.
 *
 * <h3>Phóng bằng transform</h3>
 *
 * `scale` + `translate` trên chính thẻ ảnh: bố cục trang không xê dịch khi phóng. Phóng bằng nút,
 * Ctrl/⌘ + lăn chuột (hoặc chụm trên trackpad), chụm hai ngón trên màn cảm ứng, bấm/chạm đúp, hay
 * phím + − 0. Khung chỉ cắt phần ảnh ĐÃ PHÓNG tràn ra ngoài — ở mức 100% ảnh luôn hiện trọn.
 *
 * <h3>Toàn màn hình</h3>
 *
 * Dùng Fullscreen API khi trình duyệt có; Safari trên iPhone không cho phần tử thường vào toàn màn
 * hình, nên ở đó khung phủ kín màn hình bằng CSS (lightbox) — cùng nút, cùng hành vi.
 */
export function ZoomableMapImage({
  src,
  alt,
  onRatio,
  overlay,
}: {
  src: string;
  alt: string;
  /**
   * Lớp đè lên ảnh (vùng bấm chọn khu). Phóng và kéo cùng ảnh; phải tự canh theo khung bằng
   * `viewBox` + `xMidYMid meet` như ảnh `object-fit: contain`.
   */
  overlay?: ReactNode;
  /** Tỷ lệ rộng/cao của ảnh, báo mỗi khi ảnh tải xong. */
  onRatio?: (ratio: number) => void;
}) {
  /** Phần tử vào toàn màn hình: khung ảnh + hàng nút bên dưới. */
  const rootRef = useRef<HTMLDivElement>(null);
  /** Vùng cắt ảnh khi phóng — kích thước của nó là mốc kẹp độ lệch. */
  const frameRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(rootRef);
  const [lightbox, setLightbox] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const [load, setLoad] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const imageRef = useRef<HTMLImageElement>(null);

  const readRatio = useCallback(
    (img: HTMLImageElement | null) => {
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const next = img.naturalWidth / img.naturalHeight;
        setRatio(next);
        setLoad('ready');
        onRatio?.(next);
      }
    },
    [onRatio],
  );
  // Ảnh đã nằm trong cache thì tải xong TRƯỚC khi React gắn `onLoad` lúc hydrate, và sự kiện ấy
  // không bao giờ tới. Đọc lại một lần sau khi mount để khung vẫn lấy được đúng tỷ lệ ảnh.
  useEffect(() => {
    const img = imageRef.current;
    if (img?.complete) {
      if (img.naturalWidth > 0) readRatio(img);
      else if (img.currentSrc) setLoad('error');
    }
  }, [readRatio, src, attempt]);

  /** Kẹp độ lệch để ảnh phóng to luôn phủ kín khung — không lộ khoảng trống ở mép. */
  const clampOffset = useCallback((x: number, y: number, z: number) => {
    const frame = frameRef.current;
    if (!frame) return { x: 0, y: 0 };
    const maxX = ((z - 1) * frame.clientWidth) / 2;
    const maxY = ((z - 1) * frame.clientHeight) / 2;
    return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
  }, []);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const zoomTo = useCallback(
    (next: number) => {
      const previous = zoomRef.current;
      const z = Math.min(MAX_ZOOM, Math.max(1, next));
      zoomRef.current = z;
      setZoom(z);
      setOffset((o) => clampOffset((o.x * z) / previous, (o.y * z) / previous, z));
    },
    [clampOffset],
  );
  const reset = useCallback(() => {
    zoomRef.current = 1;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  // --- Kéo, chụm, chạm đúp -----------------------------------------------------------------
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Bấm vào nút trên thanh điều khiển thì không phải bắt đầu kéo: giữ con trỏ lại ở khung sẽ
    // nuốt mất cú bấm của nút.
    if ((event.target as Element).closest('button')) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Bấm vào một khu của lớp đè: không giữ con trỏ ở khung — giữ thì cú bấm bị chuyển sang khung
    // và khu không nhận được click. Kéo bắt đầu từ khu vẫn chạy vì pointermove nổi bọt lên khung.
    const onZone = (event.target as Element).closest('[data-zone-code]') !== null;
    if (pointers.current.size === 2) {
      pinch.current = { distance: spread(), zoom: zoomRef.current };
      drag.current = null;
    } else if (zoomRef.current > 1) {
      drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
    }
    if (!onZone && (pointers.current.size > 1 || zoomRef.current > 1)) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const distance = spread();
      if (pinch.current.distance > 0) {
        zoomTo((pinch.current.zoom * distance) / pinch.current.distance);
      }
      return;
    }
    const start = drag.current;
    if (!start) return;
    setOffset(
      clampOffset(
        start.ox + event.clientX - start.x,
        start.oy + event.clientY - start.y,
        zoomRef.current,
      ),
    );
  };
  const endPointer = (event: PointerEvent<HTMLDivElement>) => {
    const moved = drag.current
      ? Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) > 6
      : false;
    const wasPinch = pinch.current !== null;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    drag.current = null;
    if (event.type !== 'pointerup' || moved || wasPinch) return;
    if ((event.target as Element).closest('button')) return;
    // Chạm đúp: phóng vào (hoặc về 100% nếu đang phóng). Chuột dùng `dblclick` bên dưới.
    if (event.pointerType === 'touch') {
      const now = event.timeStamp;
      const previous = lastTap.current;
      if (
        previous &&
        now - previous.t < DOUBLE_TAP_MS &&
        Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 30
      ) {
        lastTap.current = null;
        if (zoomRef.current > 1) reset();
        else zoomTo(2);
      } else {
        lastTap.current = { t: now, x: event.clientX, y: event.clientY };
      }
    }
  };

  // Ctrl/⌘ + lăn chuột (hoặc chụm trên trackpad) để phóng; lăn thường vẫn cuộn trang. Gắn tay với
  // `passive: false`: `onWheel` của React là listener thụ động, gọi preventDefault trong đó vừa
  // không chặn được trình duyệt phóng cả trang vừa in lỗi ra Console.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const listener = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(event.deltaY < 0 ? zoomRef.current * 1.15 : zoomRef.current / 1.15);
    };
    frame.addEventListener('wheel', listener, { passive: false });
    return () => frame.removeEventListener('wheel', listener);
  }, [zoomTo]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === '+' || event.key === '=') zoomTo(zoomRef.current * STEP);
    else if (event.key === '-' || event.key === '_') zoomTo(zoomRef.current / STEP);
    else if (event.key === '0') reset();
    else if (event.key === 'Escape' && lightbox) setLightbox(false);
    else return;
    event.preventDefault();
  };

  // Lightbox CSS: khoá cuộn trang phía sau, Esc để thoát (xem `onKeyDown`).
  useEffect(() => {
    if (!lightbox) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    rootRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
    };
  }, [lightbox]);

  const expanded = fullscreen.active || lightbox;
  const toggleFullscreen = () => {
    reset();
    if (fullscreen.supported) fullscreen.toggle();
    else setLightbox((open) => !open);
  };

  const frameStyle = ratio ? ({ '--map-ratio': ratio } as CSSProperties) : undefined;

  return (
    <div
      ref={rootRef}
      className={styles.viewer}
      style={frameStyle}
      data-lightbox={lightbox ? 'true' : undefined}
      role="group"
      aria-label={`${alt}. Phím + và − để phóng, 0 để đặt lại.`}
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      <div
        ref={frameRef}
        className={styles.frame}
        data-zoomed={zoom > 1 ? 'true' : undefined}
        data-state={load}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onDoubleClick={(event) => {
          if ((event.target as Element).closest('button, [data-zone-code]')) return;
          if (zoomRef.current > 1) reset();
          else zoomTo(2);
        }}
      >
        {load === 'error' ? (
          <div className={styles.state} role="alert">
            <p>Không tải được ảnh sơ đồ.</p>
            <button
              type="button"
              className={styles.retry}
              onClick={() => {
                setLoad('loading');
                setAttempt((value) => value + 1);
              }}
            >
              Thử lại
            </button>
          </div>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh từ kho vật thể, tên miền
                cấu hình lúc chạy nên không khai trước được cho next/image. */}
            <img
              key={attempt}
              className={styles.image}
              src={attempt > 0 ? `${src}${src.includes('?') ? '&' : '?'}r=${attempt}` : src}
              alt={alt}
              draggable={false}
              ref={imageRef}
              decoding="async"
              onLoad={(event) => readRatio(event.currentTarget)}
              onError={() => setLoad('error')}
              style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
            />
            {overlay && load === 'ready' ? (
              <div
                className={styles.overlay}
                style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
              >
                {overlay}
              </div>
            ) : null}
            {load === 'loading' ? (
              <div className={styles.state} aria-live="polite">
                <p>Đang tải sơ đồ…</p>
              </div>
            ) : null}
          </>
        )}
      </div>
      {/* Thanh nút nằm DƯỚI ảnh chứ không đè lên góc ảnh: góc trên của sơ đồ ban tổ chức thường
          là tên chương trình hoặc chú thích hạng vé — đúng thứ khách cần đọc. */}
      <div className={styles.bar}>
        <span className={styles.barHint}>Kéo khi đã phóng · bấm đúp để phóng nhanh</span>
        <MapViewerToolbar
          className={styles.toolbar}
          zoomPercent={Math.round(zoom * 100)}
          canZoomIn={load === 'ready' && zoom < MAX_ZOOM}
          canZoomOut={zoom > 1}
          onZoomIn={() => zoomTo(zoom * STEP)}
          onZoomOut={() => zoomTo(zoom / STEP)}
          onReset={reset}
          canReset={zoom > 1}
          onToggleFullscreen={load === 'error' ? undefined : toggleFullscreen}
          fullscreen={expanded}
        />
      </div>
    </div>
  );
}
