'use client';

import { MapViewerToolbar, useFullscreen } from '@nexaticket/ui';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import styles from './zoomable-map-image.module.css';

const MAX_ZOOM = 5;
const STEP = 1.4;

/**
 * Ảnh sơ đồ ban tổ chức tải lên, xem được ở nhiều mức phóng.
 *
 * <h3>Khung ôm sát ảnh</h3>
 *
 * Khung lấy đúng tỷ lệ của ảnh (đọc từ `naturalWidth/Height` khi ảnh tải xong) rồi co theo trần
 * chiều cao. Bản cũ để khung rộng hết cột và cao cố định, nên một sơ đồ dọc như của nhà hát bị kẹp
 * giữa hai mảng trống lớn. `contain` vẫn giữ nguyên: không bao giờ cắt hay kéo giãn sơ đồ.
 *
 * <h3>Phóng bằng transform, không đổi kích thước ảnh</h3>
 *
 * `scale` + `translate` trên chính thẻ ảnh: bố cục trang không xê dịch khi phóng, và trình duyệt
 * phóng bằng GPU. Kéo để di chuyển chỉ có hiệu lực khi đã phóng, và bị kẹp để mép ảnh không trôi
 * vào giữa khung.
 */
export function ZoomableMapImage({ src, alt }: { src: string; alt: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(frameRef);
  const [ratio, setRatio] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const readRatio = useCallback((img: HTMLImageElement | null) => {
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setRatio(img.naturalWidth / img.naturalHeight);
    }
  }, []);
  // Ảnh đã nằm trong cache thì tải xong TRƯỚC khi React gắn `onLoad` lúc hydrate, và sự kiện ấy
  // không bao giờ tới. Đọc lại một lần sau khi mount để khung vẫn lấy được đúng tỷ lệ ảnh.
  useEffect(() => {
    const img = imageRef.current;
    if (img?.complete) readRatio(img);
  }, [readRatio, src]);

  /** Kẹp độ lệch để ảnh phóng to luôn phủ kín khung — không lộ khoảng trống ở mép. */
  const clampOffset = useCallback((x: number, y: number, z: number) => {
    const frame = frameRef.current;
    if (!frame) return { x: 0, y: 0 };
    const maxX = ((z - 1) * frame.clientWidth) / 2;
    const maxY = ((z - 1) * frame.clientHeight) / 2;
    return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
  }, []);

  const zoomTo = useCallback(
    (next: number) => {
      const z = Math.min(MAX_ZOOM, Math.max(1, next));
      setZoom(z);
      setOffset((o) => clampOffset((o.x * z) / zoom, (o.y * z) / zoom, z));
    },
    [clampOffset, zoom],
  );
  const reset = useCallback(() => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    // Bấm vào nút trên thanh điều khiển thì không phải bắt đầu kéo: giữ con trỏ lại ở khung sẽ
    // nuốt mất cú bấm của nút.
    if ((event.target as Element).closest('button')) return;
    drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    setOffset(clampOffset(start.ox + event.clientX - start.x, start.oy + event.clientY - start.y, zoom));
  };
  const endDrag = () => {
    drag.current = null;
  };
  // Ctrl/⌘ + lăn chuột để phóng, giống sơ đồ hệ thống vẽ; lăn thường vẫn cuộn trang.
  // Gắn tay với `passive: false`: `onWheel` của React là listener thụ động, gọi preventDefault trong
  // đó vừa không chặn được trình duyệt phóng cả trang vừa in lỗi ra Console.
  const wheelZoom = useRef<(event: WheelEvent) => void>(() => {});
  wheelZoom.current = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomTo(event.deltaY < 0 ? zoom * 1.15 : zoom / 1.15);
  };
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const listener = (event: WheelEvent) => wheelZoom.current(event);
    frame.addEventListener('wheel', listener, { passive: false });
    return () => frame.removeEventListener('wheel', listener);
  }, []);

  const frameStyle = ratio ? ({ '--map-ratio': ratio } as CSSProperties) : undefined;

  return (
    <div
      ref={frameRef}
      className={styles.frame}
      style={frameStyle}
      data-zoomed={zoom > 1 ? 'true' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- ảnh từ kho vật thể, tên miền cấu
          hình lúc chạy nên không khai trước được cho next/image. */}
      <img
        className={styles.image}
        src={src}
        alt={alt}
        draggable={false}
        ref={imageRef}
        onLoad={(event) => readRatio(event.currentTarget)}
        style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
      />
      <MapViewerToolbar
        className={styles.toolbar}
        zoomPercent={Math.round(zoom * 100)}
        canZoomIn={zoom < MAX_ZOOM}
        canZoomOut={zoom > 1}
        onZoomIn={() => zoomTo(zoom * STEP)}
        onZoomOut={() => zoomTo(zoom / STEP)}
        onReset={reset}
        canReset={zoom > 1}
        onToggleFullscreen={fullscreen.supported ? fullscreen.toggle : undefined}
        fullscreen={fullscreen.active}
      />
    </div>
  );
}
