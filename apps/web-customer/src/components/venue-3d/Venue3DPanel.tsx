'use client';

import type { FloorPlan } from '@nexaticket/ts-sdk';
import { useMemo } from 'react';
import { venueFromFloorPlan, type ZonePricing } from './fromFloorPlan';
import { describeView } from './geometry';
import type { VenueEvent3D } from './types';
import { Venue3DViewer } from './Venue3DViewer';
import styles from './venue-3d.module.css';

/** Màn chọn vé cuộn tới đây khi khách bấm "Xem góc nhìn 3D" ở một khu. */
export const VENUE_3D_PANEL_ID = 'venue-3d-panel';

export interface Venue3DPanelProps {
  eventId: string;
  title: string;
  floorPlan: FloorPlan;
  /** Các khu đang bán của suất này — chỉ cần mã khu, giá và loại vé. */
  zones: ZonePricing[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `zoneCode` đang ngồi thử; `null` là nhìn toàn cảnh. */
  selectedZone: string | null;
  onSelectZone: (zoneCode: string | null) => void;
}

/**
 * Khối "Góc nhìn 3D" của màn chọn vé.
 *
 * <h3>Đóng sẵn, mở mới tải</h3>
 *
 * Khung 3D chỉ được dựng khi khách bấm mở. Khách đến đây để mua vé; phần lớn không cần nó, và
 * dựng sẵn nghĩa là mọi người — kể cả người dùng điện thoại yếu — đều phải tải thư viện 3D và
 * chạy một cảnh 60 khung/giây ngay cạnh nút thanh toán.
 *
 * <h3>Không giữ trạng thái</h3>
 *
 * Mở/đóng và khu đang xem đều do màn chọn vé nắm, vì chính nó mới biết khách vừa bấm vào khu nào
 * trong danh sách.
 */
export function Venue3DPanel({
  eventId,
  title,
  floorPlan,
  zones,
  open,
  onOpenChange,
  selectedZone,
  onSelectZone,
}: Venue3DPanelProps) {
  const venue = useFloorPlanVenue(floorPlan, zones, eventId, title);

  if (!venue) return null;

  return (
    <section id={VENUE_3D_PANEL_ID} className={styles.panel} aria-label="Góc nhìn 3D từ chỗ ngồi">
      <div className={styles.panelHead}>
        <div>
          <h2 className={styles.panelTitle}>Góc nhìn 3D từ chỗ ngồi</h2>
          <p className={styles.panelNote}>
            Ngồi thử từng khu để xem sân khấu trông thế nào trước khi chọn vé.
          </p>
        </div>
        <button
          type="button"
          className={styles.panelToggle}
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
        >
          {open ? 'Đóng' : 'Xem góc nhìn 3D'}
        </button>
      </div>

      {open ? (
        <Venue3DSeatView venue={venue} selectedZone={selectedZone} onSelectZone={onSelectZone} />
      ) : null}
    </section>
  );
}

/**
 * Mô hình 3D của một mặt bằng, dựng một lần rồi giữ nguyên.
 *
 * Mô hình chỉ phụ thuộc mặt bằng, giá và loại vé — KHÔNG phụ thuộc số chỗ còn. Sơ đồ tồn kho được
 * tải lại mỗi khi có người giữ chỗ, và dựng lại 3D theo nó là dựng lại cả khán phòng cùng vài
 * nghìn khán giả chỉ vì một con số không hề xuất hiện trong cảnh. Khoá chuỗi bên dưới giữ cho
 * `useMemo` đứng yên qua những lần tải lại đó.
 *
 * Nhận `floorPlan` rỗng để nơi gọi không phải bọc hook trong điều kiện khi mặt bằng còn đang tải.
 */
export function useFloorPlanVenue(
  floorPlan: FloorPlan | null | undefined,
  zones: ZonePricing[],
  eventId: string,
  title: string,
): VenueEvent3D | null {
  const pricingKey = JSON.stringify(
    zones.map(({ zoneCode, priceVnd, kind }) => [zoneCode, priceVnd, kind]),
  );
  return useMemo(() => {
    if (!floorPlan) return null;
    const pricing = (JSON.parse(pricingKey) as Array<[string, number, ZonePricing['kind']]>).map(
      ([zoneCode, priceVnd, kind]) => ({ zoneCode, priceVnd, kind }),
    );
    return venueFromFloorPlan(floorPlan, pricing, { id: eventId, title });
  }, [floorPlan, pricingKey, eventId, title]);
}

/**
 * Khung 3D kèm dòng mô tả góc nhìn của khu đang ngồi thử. Dùng chung cho màn chọn vé và khối sơ
 * đồ ở trang sự kiện, để hai nơi nói cùng một câu về cùng một khu.
 */
export function Venue3DSeatView({
  venue,
  selectedZone,
  onSelectZone,
}: {
  venue: VenueEvent3D;
  selectedZone: string | null;
  onSelectZone: (zoneCode: string | null) => void;
}) {
  const zone = venue.zones.find((candidate) => candidate.id === selectedZone) ?? null;
  const view = zone ? describeView(venue, zone) : null;

  return (
    <>
      <Venue3DViewer venue={venue} selectedZone={selectedZone} onSelectZone={onSelectZone} />
      <p className={styles.panelCaption} aria-live="polite">
        {zone && view ? (
          <>
            <strong>{zone.name}</strong> — cách sân khấu khoảng {Math.round(view.distanceM)} m.{' '}
            {view.summary}{' '}
          </>
        ) : null}
        Mô hình dựng từ mặt bằng khán phòng: khoảng cách là ước lượng, độ dốc khán đài là giả định.
      </p>
    </>
  );
}

/** Nút nhỏ trong từng dòng khu của danh sách: mở khung 3D và ngồi vào đúng khu đó. */
export function Venue3DZoneButton({
  zoneName,
  onClick,
}: {
  zoneName: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.zoneButton}
      onClick={onClick}
      aria-label={`Xem góc nhìn 3D từ ${zoneName}`}
    >
      Xem góc nhìn 3D
    </button>
  );
}
