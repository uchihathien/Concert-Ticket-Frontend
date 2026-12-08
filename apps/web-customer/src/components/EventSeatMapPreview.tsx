'use client';

import { usePublicFloorPlan, type PublicSession } from '@nexaticket/ts-sdk';
import { MoneyText, SeatMapCanvas, Skeleton } from '@nexaticket/ui';
import { useMemo, useState, type ReactNode } from 'react';
import styles from './seat-map-preview.module.css';
import type { ZonePricing } from './venue-3d/fromFloorPlan';
import { Venue3DSeatView, useEventVenue3D } from './venue-3d/Venue3DPanel';
import { VenueMap2D } from './venue-3d/VenueMap2D';

export interface EventSeatMapPreviewProps {
  eventSlug: string;
  /** Mọi suất của sự kiện. Giá gộp theo khu từ đây, không từ một suất riêng lẻ. */
  sessions: PublicSession[];
  /**
   * Sơ đồ ban tổ chức tải lên, backend đã giải sẵn ưu tiên sự kiện → địa điểm.
   *
   * Có thì dùng thay cho bản hệ thống tự vẽ. Đó là tấm họ đã dùng để bán vé ngoài đời: có lối
   * vào, có hướng sân khấu, nhiều khi in sẵn cả giá — những thứ hình học trong database không
   * biết. Vẽ đè cả hai lên nhau thì khách phải tự đoán tấm nào mới đúng.
   */
  seatMapImageUrl?: string | null;
}

/**
 * Sơ đồ khán phòng kèm giá từng khu, trên trang chi tiết sự kiện.
 *
 * <h3>Vì sao nó thuộc về trang này, không chỉ trang chọn chỗ</h3>
 *
 * Trang chi tiết là nơi khách quyết định <b>có mua hay không</b>. Câu hỏi của họ ở bước đó là "chỗ
 * nào nhìn rõ sân khấu, và nó bao nhiêu tiền" — bảng hạng vé trả lời được nửa sau, còn nửa trước
 * thì phải nhìn thấy hình khán phòng. Bắt họ bấm "Chọn chỗ" mới thấy được sơ đồ nghĩa là bắt cam
 * kết vào một suất cụ thể trước khi biết mình đang mua chỗ ngồi ở đâu.
 *
 * <h3>Chỉ để XEM, không chọn được</h3>
 *
 * Không truyền `onToggleSeat` và không truyền `seatMarks`: trang công khai không có tồn kho (nó
 * được cache và dùng chung cho mọi người), nên sơ đồ ở đây nói về <b>hình dạng khán phòng</b> chứ
 * không nói ghế nào còn. Vẽ ghế "còn trống" bằng dữ liệu không có thật sẽ là một lời hứa mà trang
 * chọn chỗ phải rút lại vài giây sau.
 *
 * <h3>Giá gộp theo khu, lấy khoảng thấp–cao</h3>
 *
 * Một khu có thể mang giá khác nhau giữa các suất (suất cuối tuần đắt hơn). Hiện giá của riêng suất
 * đầu là nói sai với người đang xem suất khác, nên khu nào có nhiều mức thì hiện khoảng.
 *
 * <h3>Hai cách xem: sơ đồ tĩnh và góc nhìn 3D</h3>
 *
 * Sơ đồ tĩnh trả lời "khu đó nằm ở đâu"; nó không trả lời "ngồi đó thì thấy sân khấu thế nào".
 * Sự kiện nào có mặt bằng vẽ được thì có thêm nút chuyển sang mô hình 3D dựng từ chính mặt bằng
 * ấy, và bảng giá bên cạnh thành danh sách bấm được để ngồi thử từng khu. Mặc định vẫn là sơ đồ
 * tĩnh: thư viện 3D chỉ tải khi khách bấm sang, nên người chỉ lướt qua trang không phải trả giá.
 *
 * Sự kiện có mô hình dựng tay (sân Mỹ Đình) thì sơ đồ tĩnh cũng vẽ từ chính mô hình đó, không từ
 * mặt bằng: mặt bằng của nó chỉ có mười dải hạng vé xếp chồng, còn mô hình mới có hình sân thật.
 * Ảnh do ban tổ chức tải lên vẫn được ưu tiên hơn cả hai.
 *
 * <h3>Mặt bằng hỏng thì khối này biến mất</h3>
 *
 * Không có `ErrorState`, không có ô báo lỗi. Sơ đồ là thông tin thêm; một sự kiện chưa khai hình
 * học vẫn bán vé bình thường, và một khung lỗi đỏ ở giữa trang chỉ làm khách nghĩ sự kiện có vấn đề.
 */
export function EventSeatMapPreview({
  eventSlug,
  sessions,
  seatMapImageUrl,
}: EventSeatMapPreviewProps) {
  const { data: floorPlan, isPending, isError } = usePublicFloorPlan(eventSlug);

  /** Khoảng giá của từng khu, gộp qua mọi suất. */
  const priceByZone = useMemo(() => {
    const byZone = new Map<string, { name: string; min: number; max: number }>();
    for (const session of sessions) {
      for (const tier of session.tiers) {
        const current = byZone.get(tier.zoneCode);
        if (!current) {
          byZone.set(tier.zoneCode, {
            name: tier.zoneName,
            min: tier.priceVnd,
            max: tier.priceVnd,
          });
          continue;
        }
        current.min = Math.min(current.min, tier.priceVnd);
        current.max = Math.max(current.max, tier.priceVnd);
      }
    }
    return byZone;
  }, [sessions]);

  const zones = [...priceByZone.entries()].sort((a, b) => b[1].min - a[1].min);

  // Giá thấp nhất của khu là giá chia màu trong mô hình: một khu chỉ mang một màu, và "từ … đồng"
  // là con số khách dùng để so các khu với nhau.
  const pricing = useMemo<ZonePricing[]>(
    () =>
      (floorPlan?.zones ?? []).flatMap((zone) => {
        const price = priceByZone.get(zone.zoneCode);
        return price ? [{ zoneCode: zone.zoneCode, priceVnd: price.min, kind: zone.kind }] : [];
      }),
    [floorPlan, priceByZone],
  );
  const binding = useEventVenue3D(eventSlug, floorPlan?.venueName ?? '', floorPlan, pricing);

  const [mode, setMode] = useState<'static' | '3d'>('static');
  const [zone3d, setZone3d] = useState<string | null>(null);
  const show3d = mode === '3d' && binding !== null;

  let figure: ReactNode;
  if (show3d) {
    figure = <Venue3DSeatView binding={binding} selectedZone={zone3d} onSelectZone={setZone3d} />;
  } else if (seatMapImageUrl) {
    // Có ảnh của ban tổ chức thì không cần chờ mặt bằng: ảnh đã là câu trả lời, và chờ một lời
    // gọi mạng nữa chỉ để rồi bỏ kết quả đi là làm khối này hiện muộn hơn cần thiết.
    figure = (
      <figure className={styles.imageFigure}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh từ kho vật thể, tên miền
            cấu hình lúc chạy nên không khai trước được cho next/image. */}
        <img className={styles.image} src={seatMapImageUrl} alt="Sơ đồ khu vực ghế" />
      </figure>
    );
  } else if (binding?.source === 'hand-built') {
    figure = <VenueMap2D venue={binding.venue} />;
  } else if (isPending) {
    return <Skeleton lines={6} />;
  } else if (isError || !floorPlan || floorPlan.zones.length === 0) {
    // Toạ độ ghế không nằm trong mặt bằng công khai, nên khối này chỉ vẽ hình dạng khán phòng.
    // Vẫn phải hỏi: một mặt bằng không có khu nào thì không có gì để xem.
    return null;
  } else {
    figure = (
      <div className={styles.canvas}>
        <SeatMapCanvas floorPlan={floorPlan} label={`Sơ đồ khán phòng ${floorPlan.venueName}`} />
      </div>
    );
  }

  const pickable = show3d
    ? new Set(zones.map(([zoneCode]) => zoneCode).filter((code) => binding.zoneIdFor(code)))
    : null;

  return (
    <div className={styles.block}>
      {binding ? (
        <div className={styles.modes} role="group" aria-label="Cách xem sơ đồ">
          <button
            type="button"
            className={styles.mode}
            aria-pressed={!show3d}
            onClick={() => setMode('static')}
          >
            Sơ đồ tĩnh
          </button>
          <button
            type="button"
            className={styles.mode}
            aria-pressed={show3d}
            onClick={() => setMode('3d')}
          >
            Góc nhìn 3D
          </button>
        </div>
      ) : null}

      <div className={styles.layout}>
        <div className={styles.figure}>{figure}</div>
        <div className={styles.side}>
          {show3d ? (
            <p className={styles.pickHint}>
              Bấm một khu bên dưới hoặc ngay trên mô hình để ngồi thử chỗ đó.
            </p>
          ) : null}
          <ZonePrices zones={zones} pickable={pickable} picked={zone3d} onPick={setZone3d} />
        </div>
      </div>
    </div>
  );
}

/** Bảng giá theo khu. Tách ra vì cả hai cách hiển thị sơ đồ đều kèm đúng bảng này. */
function ZonePrices({
  zones,
  pickable,
  picked,
  onPick,
}: {
  zones: Array<[string, { name: string; min: number; max: number }]>;
  /** Các khu ngồi thử được trong mô hình 3D; `null` khi đang xem sơ đồ tĩnh. */
  pickable: Set<string> | null;
  picked: string | null;
  onPick: (zoneCode: string | null) => void;
}) {
  if (zones.length === 0) return null;

  return (
    <ul className={styles.prices}>
      {zones.map(([zoneCode, price]) => {
        const row = (
          <>
            <span className={styles.zoneName}>
              {price.name}
              <span className={styles.zoneCode}>{zoneCode}</span>
            </span>
            <span className={styles.zonePrice}>
              {price.min === price.max ? (
                <MoneyText amountVnd={price.min} strong />
              ) : (
                <>
                  <MoneyText amountVnd={price.min} strong /> – <MoneyText amountVnd={price.max} />
                </>
              )}
            </span>
          </>
        );

        // Bấm lại khu đang ngồi là đứng dậy về toàn cảnh — cùng một nút, không cần nút "bỏ chọn".
        return pickable?.has(zoneCode) ? (
          <li key={zoneCode}>
            <button
              type="button"
              className={`${styles.priceRow} ${styles.priceButton}`}
              aria-pressed={picked === zoneCode}
              onClick={() => onPick(picked === zoneCode ? null : zoneCode)}
            >
              {row}
            </button>
          </li>
        ) : (
          <li key={zoneCode} className={styles.priceRow}>
            {row}
          </li>
        );
      })}
    </ul>
  );
}
