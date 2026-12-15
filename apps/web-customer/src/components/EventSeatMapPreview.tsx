'use client';

import { usePublicFloorPlan, type PublicSession } from '@nexaticket/ts-sdk';
import { MoneyText, SeatMapCanvas, Skeleton, formatVnd } from '@nexaticket/ui';
import Link from 'next/link';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import styles from './seat-map-preview.module.css';
import type { ZonePricing } from './venue-3d/fromFloorPlan';
import { Venue3DSeatView, useEventVenue3D } from './venue-3d/Venue3DPanel';
import { VenueMap2D } from './venue-3d/VenueMap2D';
import { zoneColorsOf } from './venue-3d/binding';
import { ZoomableMapImage } from './ZoomableMapImage';
import { tierLabel } from '@nexaticket/ui';
import {
  extraTierLabels,
  sortedZonePrices,
  summarizeZonePrices,
  zoneColorsByPrice,
  type ZonePrice,
} from '@nexaticket/ui/zone-pricing';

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

  /** Khoảng giá của từng khu, gộp qua mọi suất (logic dùng chung với app mobile). */
  const priceByZone = useMemo(() => summarizeZonePrices(sessions), [sessions]);
  const zones = sortedZonePrices(priceByZone);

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
  const modelled = useEventVenue3D(eventSlug, floorPlan?.venueName ?? '', floorPlan, pricing);
  const standingOnly = floorPlan?.zones.every((zone) => zone.kind === 'STANDING') ?? false;
  // Mô hình 3D tự sinh từ một mặt bằng toàn vé đứng cũng giả như hình 2D của nó; chỉ mô hình dựng
  // tay mới đáng mời xem.
  const binding = standingOnly && modelled?.source !== 'hand-built' ? null : modelled;

  const [mode, setMode] = useState<'static' | '3d'>('static');
  const [zone3d, setZone3d] = useState<string | null>(null);
  /** Khu khách bấm trên sơ đồ tĩnh (hoặc ở bảng giá) — tô trên sơ đồ, tô ở bảng, và mở nút mua. */
  const [zone2d, setZone2d] = useState<string | null>(null);
  const toggle2d = (code: string | null) => setZone2d((prev) => (prev === code ? null : code));

  /**
   * Giá từng khu cho tooltip trên sơ đồ. Không in thẳng lên sơ đồ nữa: bảng giá bên cạnh đã có, in
   * hai nơi là đọc một con số hai lần, và dòng giá là thứ tràn khỏi dải cung mỏng đầu tiên.
   */
  const captions = useMemo(
    () =>
      new Map(
        [...priceByZone.entries()].map(([code, price]) => [
          code,
          price.min === price.max ? formatVnd(price.min) : `từ ${formatVnd(price.min)}`,
        ]),
      ),
    [priceByZone],
  );
  const highlighted = useMemo(() => new Set(zone2d ? [zone2d] : []), [zone2d]);
  const show3d = mode === '3d' && binding !== null;
  /**
   * Màu hạng vé theo khu — đọc từ chính mô hình 3D, nên chấm màu ở bảng giá, nền khu trên sơ đồ
   * 2D và khối khu trong 3D luôn trùng nhau. Không có mô hình thì không tô (không đoán màu).
   */
  const zoneColors = useMemo(() => {
    // Màu theo hạng giá, cùng quy tắc với mô hình 3D tự dựng và với app mobile — dùng khi chưa có
    // mô hình, để sơ đồ không bao giờ là một khối xám đồng màu. Mô hình (nhất là bản dựng tay) có
    // màu riêng thì màu ấy đè lên.
    const colors = floorPlan
      ? zoneColorsByPrice(floorPlan.zones, priceByZone)
      : new Map<string, string>();
    if (binding) {
      for (const [code, color] of zoneColorsOf(binding, priceByZone.keys()))
        colors.set(code, color);
    }
    return colors;
  }, [floorPlan, binding, priceByZone]);

  let figure: ReactNode;
  if (show3d) {
    figure = <Venue3DSeatView binding={binding} selectedZone={zone3d} onSelectZone={setZone3d} />;
  } else if (seatMapImageUrl) {
    // Có ảnh của ban tổ chức thì không cần chờ mặt bằng: ảnh đã là câu trả lời, và chờ một lời
    // gọi mạng nữa chỉ để rồi bỏ kết quả đi là làm khối này hiện muộn hơn cần thiết.
    figure = <ZoomableMapImage src={seatMapImageUrl} alt="Sơ đồ khu vực ghế" />;
  } else if (binding?.source === 'hand-built') {
    figure = <VenueMap2D venue={binding.venue} />;
  } else if (isPending) {
    return <Skeleton lines={6} />;
  } else if (isError || !floorPlan || floorPlan.zones.length === 0) {
    // Toạ độ ghế không nằm trong mặt bằng công khai, nên khối này chỉ vẽ hình dạng khán phòng.
    // Vẫn phải hỏi: một mặt bằng không có khu nào thì không có gì để xem.
    return null;
  } else if (standingOnly) {
    // Toàn vé đứng thì không có mặt bằng thật: hình vẽ chỉ là các hộp tự xếp chồng trước một
    // "SÂN KHẤU" — "Cự ly 42 km" hay "Suất 09:00" bị vẽ thành khu đứng, khách tưởng là vị trí.
    // Bảng giá bên cạnh đã đủ, và vẫn chọn được hạng vé ở đó.
    figure = null;
  } else {
    figure = (
      <div className={styles.canvas}>
        <SeatMapCanvas
          floorPlan={floorPlan}
          label={`Sơ đồ khán phòng ${floorPlan.venueName}`}
          zoneCaptions={captions}
          highlightedZones={highlighted}
          onSelectZone={toggle2d}
          zoneColors={zoneColors}
          viewerControls
          hint="Bấm một khu trên sơ đồ hoặc ở bảng giá để chọn"
          // Hình này hệ thống tự vẽ từ cấu hình khu (vị trí, số hàng) — không phải bản vẽ thật của
          // khán phòng. Nói rõ để khách không coi hình dạng là cam kết.
          note="Sơ đồ minh hoạ vị trí các khu"
        />
      </div>
    );
  }

  const drawsCanvas = !show3d && !seatMapImageUrl && binding?.source !== 'hand-built';
  const pickable = show3d
    ? new Set(zones.map(([zoneCode]) => zoneCode).filter((code) => binding.zoneIdFor(code)))
    : drawsCanvas
      ? new Set(zones.map(([zoneCode]) => zoneCode))
      : null;
  const picked2d = drawsCanvas ? zone2d : null;
  const pickedName = picked2d ? priceByZone.get(picked2d)?.name : undefined;
  // Một suất có bán khu này thì vào thẳng trang chọn chỗ với khu đã chọn; nhiều suất thì khách
  // phải chọn suất trước, ở mục "Thông tin vé".
  const sessionsWithZone = picked2d
    ? sessions.filter((s) => s.tiers.some((tier) => tier.zoneCode === picked2d))
    : [];
  const buyHref =
    picked2d && sessionsWithZone.length === 1
      ? `/booking/${sessionsWithZone[0]!.id}?event=${encodeURIComponent(eventSlug)}&zone=${encodeURIComponent(picked2d)}`
      : '#thong-tin-ve';
  // Nút chung khi chưa chọn khu: một suất thì vào thẳng trang chọn chỗ của suất đó, nhiều suất thì
  // xuống mục "Thông tin vé" để chọn suất — cùng hai đích mà các nút mua khác trên trang đang dùng.
  const onlySession = sessions.length === 1 ? sessions[0] : undefined;
  const bookHref = onlySession
    ? `/booking/${onlySession.id}?event=${encodeURIComponent(eventSlug)}`
    : '#thong-tin-ve';
  // Ảnh do ban tổ chức tải lên tự tô màu theo ý họ; hệ thống không biết màu nào là hạng nào, nên
  // khi đang xem ảnh thì không hiện chấm màu (một chấm sai màu còn tệ hơn không có chấm).
  const showColors = show3d || !seatMapImageUrl;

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

      <div className={figure ? styles.layout : undefined}>
        {figure ? <div className={styles.figure}>{figure}</div> : null}
        <div className={styles.side}>
          {show3d ? (
            <p className={styles.pickHint}>
              Bấm một khu bên dưới hoặc ngay trên mô hình để ngồi thử chỗ đó.
            </p>
          ) : null}
          <ZonePrices
            zones={zones}
            pickable={pickable}
            picked={show3d ? zone3d : picked2d}
            onPick={show3d ? setZone3d : toggle2d}
            colors={showColors ? zoneColors : null}
          />
          {/* Có sơ đồ thì gợi ý đã nằm ở thanh dưới sơ đồ; chỉ nhắc ở đây khi không có hình. */}
          {drawsCanvas && !picked2d && !figure ? (
            <p className={styles.pickHint}>Bấm một hạng vé để chọn.</p>
          ) : null}
        </div>
      </div>

      {picked2d && pickedName ? (
        <Link className={styles.buyZone} href={buyHref}>
          {sessionsWithZone.length === 1 ? `Chọn vé ${pickedName}` : 'Chọn suất diễn để mua'}
        </Link>
      ) : (
        <Link className={styles.buyZone} href={bookHref}>
          Đặt vé ngay
        </Link>
      )}
    </div>
  );
}

/** Bảng giá theo khu. Tách ra vì cả hai cách hiển thị sơ đồ đều kèm đúng bảng này. */
function ZonePrices({
  zones,
  pickable,
  picked,
  onPick,
  colors,
}: {
  zones: Array<[string, ZonePrice]>;
  /** Màu hạng vé theo khu; `null` khi không có màu đáng tin để hiện. */
  colors: ReadonlyMap<string, string> | null;
  /** Các khu ngồi thử được trong mô hình 3D; `null` khi đang xem sơ đồ tĩnh. */
  pickable: Set<string> | null;
  picked: string | null;
  onPick: (zoneCode: string | null) => void;
}) {
  if (zones.length === 0) return null;

  return (
    <ul className={styles.prices} aria-label="Hạng vé">
      {zones.map(([zoneCode, price]) => {
        const color = colors?.get(zoneCode);
        // Dòng phụ chỉ khi tên hạng vé nói thêm điều gì so với tên khu. "Diamond" kèm "Hạng
        // DIAMOND", hay "Hạng 3.5 Triệu" kèm "Hạng 3.5 Triệu", là đọc cùng một chữ hai lần.
        const extra = extraTierLabels(price);
        const row = (
          <>
            <span className={styles.zoneName}>
              <span className={styles.zoneTitle}>
                {color ? (
                  <span
                    className={styles.swatch}
                    style={{ background: color }}
                    aria-hidden="true"
                  />
                ) : null}
                {price.name}
              </span>
              {extra.length > 0 ? (
                <span className={styles.zoneCode}>{extra.map(tierLabel).join(' · ')}</span>
              ) : null}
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
              // Dòng đang chọn viền bằng đúng màu khu trên sơ đồ — hai nơi cùng một tín hiệu.
              style={color ? ({ '--zone-color': color } as CSSProperties) : undefined}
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
