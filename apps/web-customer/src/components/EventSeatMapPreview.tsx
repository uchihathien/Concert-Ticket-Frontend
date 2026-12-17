'use client';

import { usePublicFloorPlan, type PublicSession } from '@nexaticket/ts-sdk';
import {
  MoneyText,
  SeatMapCanvas,
  Skeleton,
  formatVnd,
  isSessionPurchasable,
  tierLabel,
} from '@nexaticket/ui';
import {
  extraTierLabels,
  sortedZonePrices,
  summarizeZonePrices,
  zoneColorsByPrice,
  type ZonePrice,
} from '@nexaticket/ui/zone-pricing';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import styles from './seat-map-preview.module.css';
import { SEAT_MAP_VIEW_LABEL, resolveSeatMapViews, type SeatMapView } from './seat-map-views';
import type { ZonePricing } from './venue-3d/fromFloorPlan';
import { Venue3DSeatView, useEventVenue3D } from './venue-3d/Venue3DPanel';
import { VenueMap2D } from './venue-3d/VenueMap2D';
import { ImageZoneOverlay } from './venue-3d/ImageZoneOverlay';
import { zoneColorsOf } from './venue-3d/binding';
import { ZoomableMapImage } from './ZoomableMapImage';
import { useSaleClock } from '@/lib/use-sale-clock';

export interface EventSeatMapPreviewProps {
  eventSlug: string;
  /** Mọi suất của sự kiện. Giá gộp theo khu từ đây, không từ một suất riêng lẻ. */
  sessions: PublicSession[];
  /**
   * Sơ đồ ban tổ chức tải lên, backend đã giải sẵn ưu tiên sự kiện → địa điểm.
   *
   * Có thì nó là cách xem mặc định và không bao giờ bị hình hệ thống tự vẽ thay thế: đó là tấm họ
   * đã dùng để bán vé ngoài đời — có lối vào, hướng sân khấu, nhiều khi in sẵn cả giá.
   */
  seatMapImageUrl?: string | null;
  /** Giờ server dựng trang — mốc cho lần hydrate đầu của `useSaleClock`. */
  renderedAt: number;
}

/** Từ bao nhiêu hạng vé thì hiện ô tìm khu. Dưới mức này cả bảng đã nằm gọn trong một màn hình. */
const SEARCH_FROM = 12;
/** Ở bố cục một cột (điện thoại), bảng dài thu lại còn chừng này dòng cho tới khi khách mở ra. */
const COLLAPSED_ROWS = 8;

/**
 * Sơ đồ khán phòng kèm giá từng khu, trên trang chi tiết sự kiện.
 *
 * <h3>Cách xem nào hiện là do dữ liệu quyết định</h3>
 *
 * `resolveSeatMapViews` đọc ảnh sơ đồ, mặt bằng và mô hình dựng tay rồi trả về những cách xem có
 * dữ liệu thật: "Sơ đồ tĩnh" (ảnh), "Sơ đồ 2D" (vẽ từ toạ độ khu), "Góc nhìn 3D". Không có cách nào
 * thì chỉ còn bảng giá cùng một dòng nói rõ sự kiện chưa có sơ đồ vị trí — không vẽ hình giả định.
 *
 * <h3>Một lựa chọn cho cả khối</h3>
 *
 * Khu đang chọn là MỘT trạng thái dùng chung: chọn ở bảng giá, trên sơ đồ 2D hay trên mô hình 3D
 * đều là nó, và đổi cách xem không làm mất lựa chọn. Nút mua bên dưới luôn đi theo khu đó.
 *
 * <h3>Chỉ để XEM, không chọn ghế</h3>
 *
 * Trang công khai không có tồn kho (được cache, dùng chung cho mọi người), nên ở đây không có trạng
 * thái "còn/hết" — hiện nó bằng dữ liệu không có thật là một lời hứa trang chọn chỗ phải rút lại.
 *
 * <h3>Mặt bằng hỏng thì không báo lỗi</h3>
 *
 * Sơ đồ là thông tin thêm; sự kiện chưa khai hình học vẫn bán vé bình thường qua bảng giá.
 */
export function EventSeatMapPreview({
  eventSlug,
  sessions,
  seatMapImageUrl,
  renderedAt,
}: EventSeatMapPreviewProps) {
  const { data: floorPlan, isPending } = usePublicFloorPlan(eventSlug);

  // Nút mua ở khối này chỉ được dẫn vào suất CÒN BÁN — bản trước dẫn thẳng vào suất duy nhất kể cả
  // khi nó đã đóng bán, nên khách vào trang chọn chỗ rồi mới bị từ chối. Giá vẫn gộp qua mọi suất:
  // giá tham khảo là thông tin, không phải lời mời mua.
  const saleWindows = useMemo(
    () => sessions.map((session) => ({ ...session, tierCount: session.tiers.length })),
    [sessions],
  );
  const now = useSaleClock(saleWindows, renderedAt);
  const buyable = sessions.filter((_, index) => isSessionPurchasable(saleWindows[index]!, now));

  /** Khoảng giá của từng khu, gộp qua mọi suất (logic dùng chung với app mobile). */
  const priceByZone = useMemo(() => summarizeZonePrices(sessions), [sessions]);
  const zones = sortedZonePrices(priceByZone);

  const pricing = useMemo<ZonePricing[]>(
    () =>
      (floorPlan?.zones ?? []).flatMap((zone) => {
        const price = priceByZone.get(zone.zoneCode);
        return price ? [{ zoneCode: zone.zoneCode, priceVnd: price.min, kind: zone.kind }] : [];
      }),
    [floorPlan, priceByZone],
  );
  const modelled = useEventVenue3D(eventSlug, floorPlan?.venueName ?? '', floorPlan, pricing);
  const handBuilt = modelled?.source === 'hand-built';
  const { views, illustrative } = resolveSeatMapViews({
    seatMapImageUrl,
    floorPlan,
    handBuilt,
    imageInteractive: handBuilt && modelled?.venue.imagePlan !== undefined,
  });
  const binding = views.includes('3d') ? modelled : null;
  const available = views.filter((option) => option !== '3d' || binding !== null);

  const [chosenView, setChosenView] = useState<SeatMapView | null>(null);
  const view = chosenView && available.includes(chosenView) ? chosenView : (available[0] ?? null);

  /** Khu đang chọn — chung cho bảng giá, sơ đồ 2D và mô hình 3D. */
  const [selected, setSelected] = useState<string | null>(null);
  const toggle = (code: string | null) => setSelected((prev) => (prev === code ? null : code));

  const [imageRatio, setImageRatio] = useState<number | null>(null);

  /** Giá từng khu cho tooltip trên sơ đồ — không in lên sơ đồ, bảng giá bên cạnh đã có. */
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
  const highlighted = useMemo(() => new Set(selected ? [selected] : []), [selected]);

  /**
   * Màu hạng vé theo khu: cùng quy tắc với mô hình 3D và app mobile, nên chấm màu ở bảng giá, nền
   * khu trên sơ đồ 2D và khối khu trong 3D trùng nhau. Mô hình dựng tay có màu riêng thì đè lên.
   */
  const zoneColors = useMemo(() => {
    const colors = floorPlan
      ? zoneColorsByPrice(floorPlan.zones, priceByZone)
      : new Map<string, string>();
    if (binding) {
      for (const [code, color] of zoneColorsOf(binding, priceByZone.keys()))
        colors.set(code, color);
    }
    return colors;
  }, [floorPlan, binding, priceByZone]);

  if (!seatMapImageUrl && isPending) return <Skeleton lines={6} />;

  let figure: ReactNode = null;
  if (view === 'image' && seatMapImageUrl) {
    const overlay =
      handBuilt && modelled?.venue.imagePlan ? (
        <ImageZoneOverlay
          binding={modelled}
          selected={highlighted}
          onSelectZone={toggle}
          labelOf={(code) => priceByZone.get(code)?.name}
        />
      ) : undefined;
    figure = (
      <ZoomableMapImage
        src={seatMapImageUrl}
        alt="Sơ đồ khu vực ghế"
        onRatio={setImageRatio}
        overlay={overlay}
      />
    );
  } else if (view === '2d' && handBuilt && modelled) {
    figure = (
      <VenueMap2D
        venue={modelled.venue}
        zoneCodeOf={modelled.zoneCodeOf}
        onSelectZone={toggle}
        highlightedZones={highlighted}
        labelOf={(code) => priceByZone.get(code)?.name}
        hint="Bấm một khu trên sơ đồ hoặc ở bảng giá để chọn"
      />
    );
  } else if (view === '2d' && floorPlan) {
    figure = (
      <div className={styles.canvas}>
        <SeatMapCanvas
          floorPlan={floorPlan}
          label={`Sơ đồ khán phòng ${floorPlan.venueName}`}
          zoneCaptions={captions}
          highlightedZones={highlighted}
          onSelectZone={toggle}
          zoneColors={zoneColors}
          viewerControls
          hint="Bấm một khu trên sơ đồ hoặc ở bảng giá để chọn"
          // Hình hệ thống vẽ từ cấu hình khu — không phải bản vẽ thật của khán phòng.
          note={illustrative ? 'Sơ đồ minh hoạ vị trí các khu' : undefined}
        />
      </div>
    );
  } else if (view === '3d' && binding) {
    figure = (
      <Venue3DSeatView
        binding={binding}
        selectedZone={selected && binding.zoneIdFor(selected) ? selected : null}
        onSelectZone={setSelected}
      />
    );
  }

  const selectedName = selected ? priceByZone.get(selected)?.name : undefined;
  // Một suất có bán khu này thì vào thẳng trang chọn chỗ với khu đã chọn; nhiều suất thì khách
  // phải chọn suất trước, ở mục "Thông tin vé".
  const sessionsWithZone = selected
    ? buyable.filter((s) => s.tiers.some((tier) => tier.zoneCode === selected))
    : [];
  const buyHref =
    selected && sessionsWithZone.length === 1
      ? `/booking/${sessionsWithZone[0]!.id}?event=${encodeURIComponent(eventSlug)}&zone=${encodeURIComponent(selected)}`
      : '#thong-tin-ve';
  const onlySession = buyable.length === 1 ? buyable[0] : undefined;
  const bookHref = onlySession
    ? `/booking/${onlySession.id}?event=${encodeURIComponent(eventSlug)}`
    : '#thong-tin-ve';
  // Ảnh do ban tổ chức tải lên tự tô màu theo ý họ; hệ thống không biết màu nào trên ảnh là hạng
  // nào, nên khi đang xem ảnh thì không hiện chấm màu (một chấm sai màu còn tệ hơn không có chấm).
  const showColors =
    view === '2d' || view === '3d' || (handBuilt && modelled?.venue.imagePlan !== undefined);
  const portrait = view === 'image' && imageRatio !== null && imageRatio < 0.95;

  return (
    <div className={styles.block}>
      {available.length > 1 ? (
        <div className={styles.modes} role="group" aria-label="Cách xem sơ đồ">
          {available.map((option) => (
            <button
              key={option}
              type="button"
              className={styles.mode}
              aria-pressed={view === option}
              onClick={() => setChosenView(option)}
            >
              {SEAT_MAP_VIEW_LABEL[option]}
            </button>
          ))}
        </div>
      ) : null}

      <div
        className={figure ? styles.layout : undefined}
        data-shape={portrait ? 'portrait' : undefined}
      >
        {figure ? <div className={styles.figure}>{figure}</div> : null}
        <div className={styles.side}>
          {!figure && zones.length > 0 ? (
            <p className={styles.noMap}>
              Sự kiện chưa có sơ đồ vị trí các khu. Chọn hạng vé ở bảng dưới đây.
            </p>
          ) : null}
          {view === '3d' ? (
            <p className={styles.pickHint}>
              Bấm một khu bên dưới hoặc ngay trên mô hình để xem minh hoạ góc nhìn từ khu đó.
            </p>
          ) : null}
          <ZonePrices
            zones={zones}
            picked={selected}
            onPick={toggle}
            colors={showColors ? zoneColors : null}
            scrolls={figure !== null}
          />
        </div>
      </div>

      {buyable.length === 0 ? (
        <p className={styles.noMap} role="status">
          Hiện không có suất nào đang mở bán — sơ đồ và giá vé chỉ để tham khảo.
        </p>
      ) : selected && selectedName ? (
        <Link className={styles.buyZone} href={buyHref}>
          {sessionsWithZone.length === 1 ? `Chọn vé ${selectedName}` : 'Chọn suất diễn để mua'}
        </Link>
      ) : (
        <Link className={styles.buyZone} href={bookHref}>
          Đặt vé ngay
        </Link>
      )}
    </div>
  );
}

/**
 * Bỏ dấu, chữ thường, dấu câu thành khoảng trắng — để "hop tam d2" tìm ra "HỢP TÂM - D2".
 */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Bảng giá theo khu.
 *
 * Không gộp các khu thành nhóm: dữ liệu không có trường phân nhóm hạng vé, và gộp theo giá hay theo
 * tiền tố tên là đoán — hai khu cùng giá ở hai phía sân khấu vẫn là hai lựa chọn khác nhau. Thay
 * vào đó bảng dài có ô tìm khu, cuộn trong khung cao bằng sơ đồ (màn rộng) hoặc thu gọn (màn hẹp).
 */
function ZonePrices({
  zones,
  picked,
  onPick,
  colors,
  scrolls,
}: {
  zones: Array<[string, ZonePrice]>;
  picked: string | null;
  onPick: (zoneCode: string | null) => void;
  /** Màu hạng vé theo khu; `null` khi không có màu đáng tin để hiện. */
  colors: ReadonlyMap<string, string> | null;
  /** Có sơ đồ bên cạnh: bảng cuộn trong khung cao bằng sơ đồ thay vì kéo dài cả trang. */
  scrolls: boolean;
}) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const searchId = useId();
  // Chọn khu trên sơ đồ thì cuộn bảng giá tới đúng dòng đó — bảng dài cuộn trong khung riêng, dòng
  // vừa chọn có thể đang nằm khuất. `nearest`: dòng đã thấy thì không xô trang.
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!picked) return;
    const rows = listRef.current?.querySelectorAll<HTMLElement>('li[data-zone-code]') ?? [];
    const row = [...rows].find((item) => item.dataset.zoneCode === picked);
    row?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [picked]);
  if (zones.length === 0) return null;

  const needle = fold(query);
  // Mọi từ khách gõ đều phải có mặt (không cần liền nhau): "hop d2" vẫn ra "HỢP TÂM - D2".
  const words = needle ? needle.split(' ') : [];
  const shown = needle
    ? zones.filter(([code, price]) => {
        const haystack = fold([price.name, code, ...price.tiers.map(tierLabel)].join(' '));
        return words.every((word) => haystack.includes(word));
      })
    : zones;
  const pickedIndex = shown.findIndex(([code]) => code === picked);
  // Thu gọn chỉ khi không tìm kiếm và khu đang chọn không nằm trong phần bị ẩn.
  const collapsible = !needle && shown.length > COLLAPSED_ROWS + 2;
  const collapsed = collapsible && !expanded && pickedIndex < COLLAPSED_ROWS;

  return (
    <div className={styles.priceBox} data-scrolls={scrolls ? 'true' : undefined}>
      {zones.length >= SEARCH_FROM ? (
        <div className={styles.search}>
          <label className={styles.srOnly} htmlFor={searchId}>
            Tìm khu hoặc hạng vé
          </label>
          <input
            id={searchId}
            type="search"
            className={styles.searchInput}
            placeholder={`Tìm trong ${zones.length} khu…`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      ) : null}
      <ul
        ref={listRef}
        className={styles.prices}
        aria-label="Hạng vé"
        data-collapsed={collapsed ? 'true' : undefined}
      >
        {shown.map(([zoneCode, price]) => {
          const color = colors?.get(zoneCode);
          // Dòng phụ chỉ khi tên hạng vé nói thêm điều gì so với tên khu.
          const extra = extraTierLabels(price);
          return (
            <li key={zoneCode} data-zone-code={zoneCode}>
              <button
                type="button"
                className={styles.priceRow}
                // Dòng đang chọn viền bằng đúng màu khu trên sơ đồ — hai nơi cùng một tín hiệu.
                style={color ? ({ '--zone-color': color } as CSSProperties) : undefined}
                aria-pressed={picked === zoneCode}
                onClick={() => onPick(zoneCode)}
              >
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
                      <MoneyText amountVnd={price.min} strong /> –{' '}
                      <MoneyText amountVnd={price.max} />
                    </>
                  )}
                </span>
              </button>
            </li>
          );
        })}
        {shown.length === 0 ? (
          <li className={styles.empty}>Không có khu nào khớp “{query}”.</li>
        ) : null}
      </ul>
      {collapsible ? (
        <button
          type="button"
          className={styles.more}
          aria-expanded={!collapsed}
          onClick={() => setExpanded(collapsed)}
        >
          {collapsed ? `Xem tất cả ${shown.length} khu` : 'Thu gọn'}
        </button>
      ) : null}
    </div>
  );
}
