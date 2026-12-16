'use client';

import type { FloorPlan } from '@nexaticket/ts-sdk';
import { useMemo, useState } from 'react';
import { resolveSeatMapViews } from '../seat-map-views';
import { bindFloorPlanVenue, bindHandBuiltVenue, type Venue3DBinding } from './binding';
import { getVenueEvent3D } from './events';
import { venueFromFloorPlan, type ZonePricing } from './fromFloorPlan';
import { describeView } from './geometry';
import { Venue3DViewer } from './Venue3DViewer';
import styles from './venue-3d.module.css';

/** Màn chọn vé cuộn tới đây khi khách bấm "Xem góc nhìn 3D" ở một khu. */
export const VENUE_3D_PANEL_ID = 'venue-3d-panel';

export interface Venue3DPanelProps {
  /** Mô hình đã được `useSeatPicker3D` xác nhận là được phép hiện. */
  binding: Venue3DBinding;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `zoneCode` đang ngồi thử; `null` là nhìn toàn cảnh. */
  selectedZone: string | null;
  onSelectZone: (zoneCode: string | null) => void;
}

/**
 * Mô hình 3D của màn chọn vé, kèm tập khu được mời "ngồi thử".
 *
 * Khung 3D và nút "Xem góc nhìn 3D" ở từng dòng khu PHẢI đọc cùng một quyết định. Trước đây nút
 * chỉ kiểm khu có đường bao, còn khung lại ẩn mô hình khi toạ độ khu do backend tự xếp thành một
 * cột (`resolveSeatMapViews`) — nút hiện ra mà bấm không có gì mở, cũng không báo lỗi.
 */
export function useSeatPicker3D(
  eventSlug: string,
  title: string,
  floorPlan: FloorPlan | null | undefined,
  zones: ZonePricing[],
): { binding: Venue3DBinding | null; zoneCodes: Set<string> } {
  const built = useEventVenue3D(eventSlug, title, floorPlan, zones);
  return useMemo(() => {
    const none = { binding: null, zoneCodes: new Set<string>() };
    if (!built || !floorPlan) return none;
    // Cùng quy tắc với trang sự kiện: toàn vé đứng, hoặc toạ độ khu do backend tự xếp thành một
    // cột, thì mô hình tự sinh là hình giả định — không mời xem. Mô hình dựng tay luôn được.
    const { views } = resolveSeatMapViews({ floorPlan, handBuilt: built.source === 'hand-built' });
    if (!views.includes('3d')) return none;
    const zoneCodes = new Set(
      zones.map((zone) => zone.zoneCode).filter((code) => built.zoneIdFor(code) !== null),
    );
    return { binding: built, zoneCodes };
  }, [built, floorPlan, zones]);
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
  binding,
  open,
  onOpenChange,
  selectedZone,
  onSelectZone,
}: Venue3DPanelProps) {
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
        <Venue3DSeatView
          binding={binding}
          selectedZone={selectedZone}
          onSelectZone={onSelectZone}
        />
      ) : null}
    </section>
  );
}

/**
 * Mô hình 3D của một sự kiện, dựng một lần rồi giữ nguyên.
 *
 * <h3>Hai nguồn mô hình</h3>
 *
 * Sự kiện có mô hình dựng tay trong `events/` (tìm theo slug) thì dùng nó: nó có lòng chảo, mái
 * che, tháp âm thanh — những thứ mặt bằng không biết. Mọi sự kiện còn lại dùng mô hình dựng tự
 * động từ mặt bằng. Cả hai đi ra dưới cùng một hình dạng (`Venue3DBinding`), nên nơi gọi chỉ làm
 * việc với `zoneCode` và không cần biết mình đang cầm loại nào.
 *
 * <h3>Không dựng lại khi tồn kho đổi</h3>
 *
 * Mô hình chỉ phụ thuộc mặt bằng, giá và loại vé — KHÔNG phụ thuộc số chỗ còn. Sơ đồ tồn kho được
 * tải lại mỗi khi có người giữ chỗ, và dựng lại 3D theo nó là dựng lại cả khán phòng cùng vài
 * nghìn khán giả chỉ vì một con số không hề xuất hiện trong cảnh. Khoá chuỗi bên dưới giữ cho
 * `useMemo` đứng yên qua những lần tải lại đó.
 *
 * Nhận `floorPlan` rỗng để nơi gọi không phải bọc hook trong điều kiện khi mặt bằng còn đang tải.
 */
export function useEventVenue3D(
  eventSlug: string,
  title: string,
  floorPlan: FloorPlan | null | undefined,
  zones: ZonePricing[],
): Venue3DBinding | null {
  const pricingKey = JSON.stringify(
    zones.map(({ zoneCode, priceVnd, kind }) => [zoneCode, priceVnd, kind]),
  );
  return useMemo(() => {
    if (!floorPlan) return null;
    const pricing = (JSON.parse(pricingKey) as Array<[string, number, ZonePricing['kind']]>).map(
      ([zoneCode, priceVnd, kind]) => ({ zoneCode, priceVnd, kind }),
    );

    const handBuilt = getVenueEvent3D(eventSlug);
    const bound = handBuilt ? bindHandBuiltVenue(handBuilt, pricing) : null;
    if (bound) return bound;

    const venue = venueFromFloorPlan(floorPlan, pricing, { id: eventSlug, title });
    return venue ? bindFloorPlanVenue(venue) : null;
  }, [floorPlan, pricingKey, eventSlug, title]);
}

/**
 * Khung 3D kèm dòng mô tả góc nhìn của khu đang ngồi thử. Dùng chung cho màn chọn vé và khối sơ
 * đồ ở trang sự kiện, để hai nơi nói cùng một câu về cùng một khu.
 *
 * Nơi gọi nói bằng `zoneCode`. Trạng thái duy nhất giữ ở đây là BLOCK khách vừa bấm trên mô hình:
 * với mô hình dựng tay một hạng vé có nhiều block, và bấm vào block ở góc sân thì phải ngồi đúng
 * block đó chứ không bị kéo về block đại diện của hạng vé. Nơi gọi không cần — và không nên —
 * biết tới mã block.
 */
export function Venue3DSeatView({
  binding,
  selectedZone,
  onSelectZone,
}: {
  binding: Venue3DBinding;
  /** `zoneCode` đang ngồi thử; `null` là nhìn toàn cảnh. */
  selectedZone: string | null;
  onSelectZone: (zoneCode: string | null) => void;
}) {
  const { venue } = binding;
  const [clickedId, setClickedId] = useState<string | null>(null);

  // Block vừa bấm chỉ còn hiệu lực khi nó vẫn thuộc hạng vé đang chọn. Khách bấm một dòng khác
  // trong bảng giá thì lựa chọn cũ trên mô hình hết nghĩa, và camera về block đại diện.
  const zoneId =
    selectedZone === null
      ? null
      : clickedId !== null && binding.zoneCodeOf(clickedId) === selectedZone
        ? clickedId
        : binding.zoneIdFor(selectedZone);
  const zone = venue.zones.find((candidate) => candidate.id === zoneId) ?? null;
  const view = zone ? describeView(venue, zone) : null;

  return (
    <>
      <Venue3DViewer
        venue={venue}
        selectedZone={zoneId}
        onSelectZone={(id) => {
          setClickedId(id);
          onSelectZone(binding.zoneCodeOf(id));
        }}
      />
      <p className={styles.panelCaption} aria-live="polite">
        {zone && view ? (
          <>
            <strong>{zone.name}</strong> — cách sân khấu khoảng {Math.round(view.distanceM)} m.{' '}
            {view.summary} Góc nhìn minh hoạ từ một vị trí đại diện của khu, không phải từ từng
            ghế.{' '}
          </>
        ) : null}
        {binding.source === 'hand-built'
          ? 'Mô hình dựng theo sơ đồ chỗ của chương trình: khoảng cách và tầm nhìn là ước lượng.'
          : 'Mô hình minh hoạ dựng từ toạ độ các khu: khoảng cách là ước lượng, độ dốc khán đài là giả định — không phải bản vẽ thật của địa điểm.'}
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
