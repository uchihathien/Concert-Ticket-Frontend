'use client';

import type { Venue3DBinding } from './binding';
import type { Point2 } from './types';
import styles from './venue-3d.module.css';

/** Trạng thái tồn kho của một khu, khi nơi gọi biết (màn chọn vé). */
export type ZoneStock = 'held' | 'sold';

export interface ImageZoneOverlayProps {
  binding: Venue3DBinding;
  /** Mã khu đang chọn — viền sáng trên ảnh. */
  selected?: ReadonlySet<string>;
  onSelectZone?: (zoneCode: string) => void;
  /** Khu tạm hết / hết vé: phủ tối và không bấm được. */
  stockOf?: (zoneCode: string) => ZoneStock | undefined;
  /** Tên hiển thị của một mã khu (đúng tên ở bảng giá). */
  labelOf?: (zoneCode: string) => string | undefined;
}

const STOCK_LABEL: Record<ZoneStock, string> = { held: 'tạm hết vé', sold: 'hết vé' };

/**
 * Vùng bấm đặt đè lên ảnh sơ đồ tĩnh của ban tổ chức.
 *
 * Chỉ dùng được khi mô hình dựng tay khai `imagePlan` — tức là mô hình đo thẳng trên chính tấm ảnh
 * đó — nên mỗi đa giác nằm đúng lên khu vẽ trên ảnh. Ảnh vẫn là thứ khách nhìn; lớp này trong suốt,
 * chỉ hiện viền khi rê chuột / đã chọn, và phủ tối khu không còn vé.
 *
 * SVG dùng `viewBox` bằng kích thước ảnh và `xMidYMid meet` — đúng cách ảnh `object-fit: contain`
 * nằm trong khung — nên hai lớp trùng khít ở mọi cỡ khung và mức phóng.
 */
export function ImageZoneOverlay({
  binding,
  selected,
  onSelectZone,
  stockOf,
  labelOf,
}: ImageZoneOverlayProps) {
  const plan = binding.venue.imagePlan;
  if (!plan) return null;
  const toPx = ([x, z]: Point2) =>
    `${(plan.origin[0] + x * plan.pxPerMeter).toFixed(1)},${(plan.origin[1] + z * plan.pxPerMeter).toFixed(1)}`;

  return (
    <svg
      className={styles.imageOverlay}
      viewBox={`0 0 ${plan.width} ${plan.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="group"
      aria-label="Các khu trên sơ đồ — bấm để chọn"
    >
      {binding.venue.zones.map((zone) => {
        if (zone.shape !== 'floor' || zone.categoryId === null) return null;
        const code = binding.zoneCodeOf(zone.id);
        if (!code) return null;
        const name = labelOf?.(code) ?? zone.name;
        const stock = stockOf?.(code);
        const picked = selected?.has(code) ?? false;
        const disabled = stock !== undefined || !onSelectZone;
        const select = () => {
          if (!disabled) onSelectZone?.(code);
        };
        return (
          <g
            key={zone.id}
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-label={stock ? `${name} — ${STOCK_LABEL[stock]}` : name}
            aria-pressed={picked}
            aria-disabled={disabled || undefined}
            data-zone-code={code}
            data-stock={stock}
            className={styles.imageZone}
            onClick={select}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                select();
              }
            }}
          >
            <title>{stock ? `${name} · ${STOCK_LABEL[stock]}` : name}</title>
            <polygon points={zone.polygon.map(toPx).join(' ')} />
          </g>
        );
      })}
    </svg>
  );
}
