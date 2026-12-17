'use client';

import Link from 'next/link';
import {
  ApiError,
  checkPromotion,
  placeOrder,
  seatPositionsFitFloorPlan,
  useApiClient,
  useIdempotencyKey,
  usePlaceHold,
  usePublicFloorPlan,
  useSeatMap,
  type FloorPlan,
  type SeatMap,
  type StandingLine,
} from '@nexaticket/ts-sdk';
import {
  Button,
  MoneyText,
  SeatMapCanvas,
  Skeleton,
  errorMessage,
  formatNumber,
  formatVnd,
  groupZonesByPrice,
  isPurchasable,
  sessionSaleStatus,
  type SaleStatus,
  type SaleWindow,
} from '@nexaticket/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ApiErrorState } from './ApiErrorState';
import { SaleUnavailable } from './SaleUnavailable';
import { useSaleClock } from '@/lib/use-sale-clock';
import styles from './booking.module.css';
import {
  VENUE_3D_PANEL_ID,
  Venue3DPanel,
  Venue3DZoneButton,
  useSeatPicker3D,
} from './venue-3d/Venue3DPanel';
import { VenueMap2D } from './venue-3d/VenueMap2D';
import { ImageZoneOverlay } from './venue-3d/ImageZoneOverlay';
import { ZoomableMapImage } from './ZoomableMapImage';
import { tierLabel } from '@nexaticket/ui';
import { zoneColorsByPrice, type ZonePrice } from '@nexaticket/ui/zone-pricing';

export interface SeatPickerProps {
  eventSessionId: string;
  /** Khoá của mặt bằng khán phòng. Hình học thuộc địa điểm, mà địa điểm tra theo sự kiện. */
  eventSlug: string;
  eventTitle: string;
  /** Sơ đồ do ban tổ chức tải lên, backend đã giải sẵn ưu tiên sự kiện → địa điểm. */
  seatMapImageUrl?: string | null;
  /** Khu chọn sẵn 1 vé khi vào trang (bấm khu trên sơ đồ ở trang sự kiện). */
  initialZone?: string;
  /** Khung bán của suất — để khoá trang đúng lúc đóng bán, không đợi khách bấm rồi mới báo lỗi. */
  saleWindow: SaleWindow;
  /** Giờ server dựng trang, mốc cho lần hydrate đầu. */
  renderedAt: number;
}

/**
 * Chọn vé theo KHU, giữ chỗ, rồi đặt đơn.
 *
 * <h3>Vì sao không còn bấm từng ghế</h3>
 *
 * Bản trước bắt khách bấm đúng ô ghế trên sơ đồ. Điều đó đòi một thứ mà dữ liệu không luôn có:
 * toạ độ ghế phải nằm đúng chỗ trên mặt bằng. Toạ độ ấy được chốt lúc suất diễn publish, và những
 * suất publish trước khi catalog biết tính hình học đã chốt **chỉ số hàng/cột** thay vì toạ độ mét
 * — 52 trên 63 suất trong dữ liệu hiện có. Sơ đồ của chúng vẽ ra ghế của mọi khu chồng lên nhau ở
 * một góc, và những ghế rơi khỏi khung nhìn thì biến mất không báo gì.
 *
 * Nay khách nói "khu A, 2 vé" và inventory chọn hai chỗ trống gần sân khấu nhất
 * (`allocateSeatedInZone`). Đường mua không còn phụ thuộc vào việc vẽ được sơ đồ hay không, và nó
 * giống hệt đường vé đứng vốn đã chạy — một luồng thay vì hai.
 *
 * <h3>Sơ đồ vẫn hiện, nhưng chỉ để XEM</h3>
 *
 * Ba mức, theo thứ tự tin cậy: ảnh ban tổ chức tải lên (đúng thứ họ vẽ để bán vé, có lối vào, có
 * giá in kèm) → sơ đồ hệ thống tự vẽ, **nếu** toạ độ khớp mặt bằng → không có gì, chỉ danh sách
 * khu. Không bao giờ vẽ một sơ đồ mà mình biết là sai.
 *
 * <h3>Hai khoá idempotency, không phải một</h3>
 *
 * Mỗi lời gọi có khoá riêng, cùng gắn với LỰA CHỌN hiện tại. Dùng chung một khoá cho cả hai là
 * sai: chúng đi tới hai service khác nhau với hai bảng idempotency khác nhau, và nếu bước hai hỏng
 * phải thử lại thì bước một không được coi là "đã làm rồi" theo khoá của bước hai.
 *
 * Khoá đổi khi lựa chọn đổi — đó là lý do `useIdempotencyKey` nhận danh sách phụ thuộc. Giữ nguyên
 * khoá qua các lựa chọn khác nhau thì lần bấm thứ hai sẽ nhận lại kết quả của lần thứ nhất, tức là
 * khách trả tiền cho những vé mình đã bỏ chọn.
 */
export function SeatPicker({
  eventSessionId,
  eventSlug,
  eventTitle,
  seatMapImageUrl,
  initialZone,
  saleWindow,
  renderedAt,
}: SeatPickerProps) {
  const router = useRouter();
  // Suất có thể đóng bán NGAY lúc khách đang chọn vé. Đồng hồ này nhảy đúng mốc đóng bán; còn nếu
  // inventory từ chối (`SALES_CLOSED` — đồng hồ máy khách lệch, hay ban tổ chức vừa dừng bán) thì
  // lời của backend thắng.
  const saleWindows = useMemo(() => [saleWindow], [saleWindow]);
  const saleNow = useSaleClock(saleWindows, renderedAt);
  const [closedByServer, setClosedByServer] = useState(false);
  const clockStatus = sessionSaleStatus(saleWindow, saleNow);
  const saleStatus: SaleStatus =
    closedByServer && isPurchasable(clockStatus) ? 'SALES_CLOSED' : clockStatus;
  const salesOpen = isPurchasable(saleStatus);
  const client = useApiClient();
  // Gốc realtime-gateway; bỏ trống thì SDK suy ra từ gốc API (cùng máy, cổng 8100).
  const { data, isPending, isError, error, refetch } = useSeatMap(eventSessionId, {
    realtimeUrl: process.env.NEXT_PUBLIC_REALTIME_URL || undefined,
  });
  // Mặt bằng hỏng KHÔNG chặn việc mua vé: nó chỉ quyết định có vẽ được sơ đồ hay không. Nên không
  // có `isError` nào ở đây — thiếu mặt bằng thì phần sơ đồ biến mất, danh sách khu vẫn nguyên.
  const { data: floorPlan } = usePublicFloorPlan(eventSlug);
  const placeHold = usePlaceHold(eventSessionId);

  /** Số vé theo mã khu. Khu nào không có trong đây là chưa chọn. */
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    initialZone ? { [initialZone]: 1 } : {},
  );
  const [submitting, setSubmitting] = useState(false);
  // Mặc định KHÔNG tick sẵn: một ô đã tick sẵn không phải là sự đồng ý của ai cả.
  const [agreed, setAgreed] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Khung "ngồi thử" 3D: có mở không, và đang ngồi ở khu nào. Tách khỏi `quantities` vì xem thử
  // một khu không phải là chọn mua nó — khách thường ngó ba bốn khu rồi mới bấm dấu cộng ở một.
  const [view3dOpen, setView3dOpen] = useState(false);
  const [previewZone, setPreviewZone] = useState<string | null>(null);

  // Mã khuyến mãi: chữ khách đang gõ, và mã đã được Catalog xác nhận kèm số tiền giảm xem trước.
  const [promoInput, setPromoInput] = useState('');
  /** `forTotal`: tạm tính mà số giảm này được tính cho — lệch với tạm tính hiện tại thì hỏi lại. */
  const [promo, setPromo] = useState<{
    code: string;
    discountVnd: number;
    forTotal: number;
  } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);

  const holdKey = useIdempotencyKey([quantities]);
  // Mã đi cùng lần đặt đơn: đổi mã là một ý định mua khác, phải có khoá khác — giữ khoá cũ thì lần
  // thử với mã mới nhận lại kết quả của lần thử với mã cũ.
  const orderKey = useIdempotencyKey([quantities, promo?.code ?? null]);

  const map = data?.data ?? null;

  const offers = useMemo(() => buildOffers(map, floorPlan ?? null), [map, floorPlan]);

  // Số vé đã chọn không được vượt số còn lại: khách vào thẳng từ sơ đồ với `?zone=` (1 vé chọn
  // sẵn) đúng lúc khu vừa bị người khác giữ hết, hay đang xem thì WebSocket báo khu hết — bộ đếm
  // phải về đúng số còn mua được, không thì nút giữ chỗ gửi đi một yêu cầu chắc chắn bị từ chối.
  useEffect(() => {
    if (submitting || offers.length === 0) return;
    setQuantities((current) => {
      let changed = false;
      const next = { ...current };
      for (const offer of offers) {
        const quantity = next[offer.zoneCode] ?? 0;
        if (quantity > offer.available) {
          next[offer.zoneCode] = Math.max(0, offer.available);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [offers, submitting]);

  const picked = useMemo(
    () =>
      offers
        .map((offer) => ({ offer, quantity: quantities[offer.zoneCode] ?? 0 }))
        .filter((line) => line.quantity > 0),
    [offers, quantities],
  );

  /**
   * Toạ độ ghế lấy từ sơ đồ tồn kho, không từ mặt bằng.
   *
   * Mặt bằng công khai cố ý không mang ghế — chúng đã nằm ở đây kèm trạng thái còn/hết, và trả
   * lần thứ hai là gửi 5.000 dòng mà không thêm thông tin gì.
   */
  const seatPositions = useMemo(() => {
    const positions = new Map<string, { x: number; y: number }>();
    for (const seat of map?.seats ?? []) {
      if (seat.posX !== null && seat.posY !== null) {
        positions.set(seat.seatCode, { x: seat.posX, y: seat.posY });
      }
    }
    return positions;
  }, [map]);

  const groups = useMemo(() => groupZonesByPrice(offers), [offers]);

  /** Khu hết chỗ trống: "held" (còn người đang giữ, có thể mở lại) hay "sold" (đã bán hết). */
  const zoneStock = (zoneCode: string) => {
    const offer = offers.find((candidate) => candidate.zoneCode === zoneCode);
    return offer ? stockOf(offer) : undefined;
  };

  const availableByZone = useMemo(
    () => new Map(offers.map((offer) => [offer.zoneCode, offer.available])),
    [offers],
  );

  /**
   * Màu hạng vé và giá theo khu — cùng quy tắc với trang chi tiết sự kiện và mô hình 3D
   * (`zoneColorsByPrice`), để khách thấy cùng một khu mang cùng một màu ở cả hai trang. Giá hiện
   * trong tooltip trên sơ đồ.
   */
  const zonePrices = useMemo(
    () =>
      new Map<string, ZonePrice>(
        offers.map((offer) => [
          offer.zoneCode,
          { name: offer.name, min: offer.priceVnd, max: offer.priceVnd, tiers: [] },
        ]),
      ),
    [offers],
  );
  const zoneColors = useMemo(
    () => (floorPlan ? zoneColorsByPrice(floorPlan.zones, zonePrices) : new Map<string, string>()),
    [floorPlan, zonePrices],
  );
  const zoneCaptions = useMemo(
    () => new Map(offers.map((offer) => [offer.zoneCode, formatVnd(offer.priceVnd)])),
    [offers],
  );

  /**
   * Vẽ được sơ đồ hệ thống không.
   *
   * `seatPositionsFitFloorPlan` là phần mới và là phần quan trọng: thiếu nó thì một suất mang toạ
   * độ cũ vẫn "vẽ được" — ra một khán phòng sai mà không ai biết. Xem ghi chú của hàm đó.
   */
  const canDrawMap = Boolean(
    floorPlan && seatPositions.size > 0 && seatPositionsFitFloorPlan(floorPlan, seatPositions),
  );

  const unitCount = picked.reduce((sum, line) => sum + line.quantity, 0);
  const total = picked.reduce((sum, line) => sum + line.offer.priceVnd * line.quantity, 0);

  // Trần mua do backend tính và trả về, không phải hằng số ở đây: nó là kết quả của chuỗi kế thừa
  // suất diễn → tổ chức → nền tảng, và còn trừ đi số vé người này đã mua ở những lần trước.
  const allowance = map?.purchaseAllowance ?? null;
  const overAllowance = allowance !== null && unitCount > allowance.remaining;
  /** Còn mua được bao nhiêu SAU lựa chọn đang có — con số khách cần, không phải con số lúc mở trang. */
  const remainingAfterPick = allowance !== null ? Math.max(0, allowance.remaining - unitCount) : 0;

  /**
   * Tạm tính đổi thì số tiền giảm cũng đổi (mã phần trăm, đơn tối thiểu) — hỏi lại Catalog thay vì
   * giữ con số cũ. Số giảm thật vẫn do Ordering chốt lúc đặt đơn; đây chỉ là để khách thấy đúng.
   */
  const appliedCode = promo?.code ?? null;
  const promoTotal = promo?.forTotal ?? null;
  useEffect(() => {
    if (!appliedCode || promoTotal === total) return;
    let cancelled = false;
    // Bỏ hết vé thì bỏ luôn mã — không có gì để giảm. Làm trong promise để không đặt state đồng bộ
    // ngay trong effect.
    const request =
      total === 0
        ? Promise.resolve(null)
        : checkPromotion(client, eventSessionId, appliedCode, total).then((result) => ({
            ...result,
            forTotal: total,
          }));
    request
      .then((result) => {
        if (!cancelled) setPromo(result);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPromo(null);
        setPromoError(messageOf(error));
      });
    return () => {
      cancelled = true;
    };
  }, [appliedCode, promoTotal, total, client, eventSessionId]);

  async function applyPromo() {
    const code = promoInput.trim();
    if (!code || total === 0 || checkingPromo) return;
    setCheckingPromo(true);
    setPromoError(null);
    try {
      const result = await checkPromotion(client, eventSessionId, code, total);
      setPromo({ ...result, forTotal: total });
    } catch (error) {
      setPromo(null);
      setPromoError(messageOf(error));
    } finally {
      setCheckingPromo(false);
    }
  }

  function removePromo() {
    setPromo(null);
    setPromoError(null);
    setPromoInput('');
  }

  const discount = promo ? Math.min(promo.discountVnd, total) : 0;

  const pickedZones = useMemo(() => new Set(picked.map((line) => line.offer.zoneCode)), [picked]);

  /**
   * Mô hình 3D và những khu được mời "ngồi thử". Nút ở từng dòng khu và khung 3D đọc cùng một
   * quyết định (`useSeatPicker3D`), nên không còn nút nào bấm vào mà không mở ra gì.
   */
  const { binding: venue3d, zoneCodes: zonesIn3d } = useSeatPicker3D(
    eventSlug,
    eventTitle,
    floorPlan,
    offers,
  );

  /**
   * Bấm thẳng lên sơ đồ là chọn khu: thêm 1 vé nếu khu chưa có vé nào, rồi đưa khách xuống đúng
   * dòng của khu ấy để chỉnh số lượng. Dùng chung cho sơ đồ mặt bằng và sơ đồ vẽ từ mô hình.
   */
  function pickZoneFromMap(zoneCode: string) {
    const offer = offers.find((candidate) => candidate.zoneCode === zoneCode);
    if (!offer || offer.available <= 0) return;
    if ((quantities[zoneCode] ?? 0) === 0) setQuantity(zoneCode, 1);
    const row = document.getElementById(`zone-row-${zoneCode}`);
    // Khu nằm trong một nhóm giá đang gập thì mở nhóm ra trước, nếu không cuộn tới đâu cũng không
    // thấy.
    const group = row?.closest('details');
    if (group) group.open = true;
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function setQuantity(zoneCode: string, quantity: number) {
    setFailure(null);
    setQuantities((current) => ({ ...current, [zoneCode]: Math.max(0, quantity) }));
    // Khung 3D đi theo khu khách vừa thêm vé: đang mở thì bay sang đó, chưa mở thì lần mở tới
    // bắt đầu ở đúng khu khách đang định mua.
    if (quantity > 0 && zonesIn3d.has(zoneCode)) setPreviewZone(zoneCode);
  }

  function previewIn3d(zoneCode: string) {
    setPreviewZone(zoneCode);
    setView3dOpen(true);
    document
      .getElementById(VENUE_3D_PANEL_ID)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function clearAll() {
    setFailure(null);
    setQuantities({});
  }

  async function submit() {
    // `agreed` được kiểm cả ở đây chứ không chỉ ở thuộc tính `disabled` của nút: `disabled` là
    // chuyện của giao diện và bỏ qua được bằng công cụ phát triển, còn hàm này là đường duy nhất
    // thật sự tạo ra đơn hàng.
    if (unitCount === 0 || submitting || !agreed) return;
    setSubmitting(true);
    setFailure(null);

    const seatedZones: StandingLine[] = picked
      .filter((line) => line.offer.kind === 'SEATED')
      .map((line) => ({ zoneCode: line.offer.zoneCode, quantity: line.quantity }));
    const standing: StandingLine[] = picked
      .filter((line) => line.offer.kind === 'STANDING')
      .map((line) => ({ zoneCode: line.offer.zoneCode, quantity: line.quantity }));

    try {
      const hold = await placeHold.mutateAsync({
        seatedZones: seatedZones.length > 0 ? seatedZones : undefined,
        standing: standing.length > 0 ? standing : undefined,
        idempotencyKey: holdKey.getKey(),
      });

      const order = await placeOrder(
        client,
        { holdId: hold.holdId, promotionCode: promo?.code },
        orderKey.getKey(),
      );

      // `replace` chứ không `push`: quay lại trang chọn chỗ sau khi đã có đơn là quay về một bảng
      // số chỗ mà những vé vừa lấy đã bị trừ đi.
      router.replace(`/orders/${order.orderId}/pay`);
    } catch (error) {
      // Giữ chỗ hỏng gần như luôn vì người khác vừa lấy mất chỗ, hoặc vì chạm trần mua. Cả hai đều
      // cần số liệu mới: giữ nguyên màn hình cũ thì khách bấm lại đúng con số vừa bị từ chối.
      if (error instanceof ApiError && error.code === 'SALES_CLOSED') {
        // Không làm mới sơ đồ, không cho bấm lại: thử lại bao nhiêu lần cũng bị từ chối.
        setClosedByServer(true);
        setSubmitting(false);
        return;
      }
      setFailure(messageOf(error));
      // Mã bị từ chối lúc chốt đơn (vừa hết lượt, vừa hết hạn): bỏ mã để lần bấm sau không vấp lại.
      if (error instanceof ApiError && error.code === 'PROMOTION_INVALID') setPromo(null);
      setQuantities({});
      void refetch();
      setSubmitting(false);
    }
  }

  if (isPending) {
    return (
      <div className={styles.loading} aria-busy="true">
        <Skeleton height={44} />
        <Skeleton height={320} />
        <Skeleton height={220} />
      </div>
    );
  }

  // Đóng bán khi đang chọn: thay cả trang bằng lời giải thích. Đang gửi thì để lượt gửi đi hết —
  // lượt giữ chỗ tạo trước mốc đóng là hợp lệ và đi tiếp sang thanh toán theo TTL hiện có.
  if (!salesOpen && !submitting) {
    return <SaleUnavailable status={saleStatus} session={saleWindow} eventSlug={eventSlug} />;
  }

  if (isError || !map) {
    return <ApiErrorState error={error} onRetry={() => void refetch()} />;
  }

  const soldOut = offers.length > 0 && offers.every((offer) => offer.available === 0);

  return (
    <div className={styles.layout}>
      <div className={styles.map}>
        {soldOut ? <p className={styles.soldOut}>Suất này đã bán hết.</p> : null}

        {venue3d?.source === 'hand-built' && venue3d.venue.imagePlan && seatMapImageUrl ? (
          <figure className={styles.planFigure}>
            <ZoomableMapImage
              src={seatMapImageUrl}
              alt={`Sơ đồ chỗ ${eventTitle}`}
              overlay={
                <ImageZoneOverlay
                  binding={venue3d}
                  selected={pickedZones}
                  onSelectZone={pickZoneFromMap}
                  stockOf={zoneStock}
                  labelOf={(code) => offers.find((offer) => offer.zoneCode === code)?.name}
                />
              }
            />
            <figcaption className={styles.planCaption}>
              Bấm vào một khu trên sơ đồ để thêm 1 vé ở khu đó — khu đã chọn được viền sáng, khu đã
              hết chỗ bị làm mờ. Hệ thống tự xếp ghế tốt nhất còn trống.
            </figcaption>
          </figure>
        ) : venue3d?.source === 'hand-built' ? (
          <figure className={styles.planFigure}>
            <VenueMap2D
              venue={venue3d.venue}
              zoneCodeOf={venue3d.zoneCodeOf}
              highlightedZones={pickedZones}
              onSelectZone={pickZoneFromMap}
              stockOf={zoneStock}
              labelOf={(code) => offers.find((offer) => offer.zoneCode === code)?.name}
              hint="Bấm vào một khu để thêm 1 vé ở khu đó. Khu bạn đã chọn vé được viền sáng."
            />
            <figcaption className={styles.planCaption}>
              Sơ đồ vẽ theo sơ đồ chỗ của chương trình. Chọn khu trên sơ đồ hoặc ở danh sách bên
              dưới — hệ thống tự xếp ghế tốt nhất còn trống.
              {seatMapImageUrl ? (
                <>
                  {' '}
                  <a href={seatMapImageUrl} target="_blank" rel="noreferrer">
                    Xem ảnh sơ đồ gốc
                  </a>
                </>
              ) : null}
            </figcaption>
          </figure>
        ) : canDrawMap && floorPlan ? (
          <figure className={styles.planFigure}>
            <SeatMapCanvas
              floorPlan={floorPlan}
              seatPositions={seatPositions}
              availableByZone={availableByZone}
              highlightedZones={pickedZones}
              zoneColors={zoneColors}
              zoneCaptions={zoneCaptions}
              viewerControls
              note="Sơ đồ minh hoạ vị trí các khu"
              hint="Bấm vào một khu để thêm 1 vé ở khu đó. Khu bạn đã chọn vé được tô màu."
              onSelectZone={pickZoneFromMap}
              label={`Sơ đồ khán phòng ${floorPlan.venueName}`}
            />
            <figcaption className={styles.planCaption}>
              Sơ đồ giúp bạn xem vị trí các khu. Chọn khu và số lượng ở danh sách bên dưới — hệ
              thống tự xếp ghế tốt nhất còn trống.
              {seatMapImageUrl ? (
                <>
                  {' '}
                  <a href={seatMapImageUrl} target="_blank" rel="noreferrer">
                    Xem ảnh sơ đồ gốc
                  </a>
                </>
              ) : null}
            </figcaption>
          </figure>
        ) : seatMapImageUrl ? (
          <figure className={styles.planFigure}>
            {/*
              `<img>` chứ không `next/image`: ảnh đến từ kho vật thể, tên miền do cấu hình quyết
              định nên không khai trước được trong `images.remotePatterns`.
            */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={styles.planImage}
              src={seatMapImageUrl}
              alt={`Sơ đồ chỗ ${eventTitle}`}
            />
            <figcaption className={styles.planCaption}>
              Sơ đồ do ban tổ chức cung cấp. Chọn khu ở danh sách bên dưới.
            </figcaption>
          </figure>
        ) : null}

        {/* Độc lập với hai nhánh sơ đồ ở trên: mô hình 3D dựng từ đường bao khu của mặt bằng,
            không cần toạ độ từng ghế, nên vẫn có khi sơ đồ 2D bị ẩn vì toạ độ ghế không khớp. */}
        {venue3d ? (
          <Venue3DPanel
            binding={venue3d}
            open={view3dOpen}
            onOpenChange={setView3dOpen}
            selectedZone={previewZone}
            onSelectZone={setPreviewZone}
          />
        ) : null}

        <section className={styles.standingBlock} aria-label="Hạng vé">
          <h2 className={styles.blockTitle}>Chọn khu</h2>
          <p className={styles.blockNote}>
            Chọn khu và số lượng vé. Với khu có ghế, hệ thống xếp cho bạn những chỗ trống gần sân
            khấu nhất — số ghế in trên vé.
            {offers.length > FLAT_LIMIT ? ' Các khu cùng giá được gom thành một hạng vé.' : ''}
          </p>

          {offers.length > FLAT_LIMIT ? (
            <div className={styles.zoneGroups}>
              {groups.map((group, index) => (
                <details
                  key={group.priceVnd}
                  className={styles.zoneGroup}
                  // Mở sẵn nhóm đầu — nhóm đắt nhất, cũng là nhóm ít khu nhất. Mở hết thì màn hình
                  // lại dài đúng như trước khi gom; đóng hết thì khách không thấy gì để bấm.
                  open={index === 0}
                >
                  <summary className={styles.zoneGroupHead}>
                    <span className={styles.zoneGroupTitle}>{group.label}</span>
                    <span className={styles.zoneGroupMeta}>
                      {group.zones.length} khu · còn {formatNumber(group.available)} chỗ
                    </span>
                    <span className={styles.zonePrice}>{formatVnd(group.priceVnd)}</span>
                  </summary>

                  <div className={styles.zoneScroll}>
                    <div className={styles.zoneGrid}>
                      {group.zones.map((offer) => (
                        <ZoneRow
                          key={offer.zoneCode}
                          offer={offer}
                          color={zoneColors.get(offer.zoneCode)}
                          quantity={quantities[offer.zoneCode] ?? 0}
                          onChange={(next) => setQuantity(offer.zoneCode, next)}
                          onPreview={
                            zonesIn3d.has(offer.zoneCode)
                              ? () => previewIn3d(offer.zoneCode)
                              : undefined
                          }
                        />
                      ))}
                    </div>
                  </div>
                </details>
              ))}
            </div>
          ) : (
            <div className={styles.zoneList}>
              {offers.map((offer) => (
                <ZoneRow
                  key={offer.zoneCode}
                  offer={offer}
                  color={zoneColors.get(offer.zoneCode)}
                  quantity={quantities[offer.zoneCode] ?? 0}
                  onChange={(next) => setQuantity(offer.zoneCode, next)}
                  onPreview={
                    zonesIn3d.has(offer.zoneCode) ? () => previewIn3d(offer.zoneCode) : undefined
                  }
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <aside
        className={styles.summary}
        data-empty={unitCount === 0 ? 'true' : undefined}
        aria-label="Vé đã chọn"
      >
        <div className={styles.summaryHead}>
          <h2 className={styles.summaryTitle}>{eventTitle}</h2>
          {unitCount > 0 ? (
            <button type="button" className={styles.clear} onClick={clearAll}>
              Bỏ hết
            </button>
          ) : null}
        </div>

        {/* Dòng đếm gọn thay cho cả danh sách khi màn hẹp — xem `.pickedCount` trong CSS. */}
        {unitCount > 0 ? <p className={styles.pickedCount}>{unitCount} vé đã chọn</p> : null}

        {unitCount === 0 ? (
          <p className={styles.summaryEmpty}>Chọn khu và số lượng vé để tiếp tục.</p>
        ) : (
          <ul className={styles.picked}>
            {picked.map(({ offer, quantity }) => (
              <li key={offer.zoneCode} className={styles.pickedItem}>
                <span className={styles.pickedName}>
                  {offer.name} · {quantity} vé
                </span>
                <MoneyText amountVnd={offer.priceVnd * quantity} />
                <button
                  type="button"
                  className={styles.remove}
                  onClick={() => setQuantity(offer.zoneCode, 0)}
                  aria-label={`Bỏ vé ${offer.name}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className={styles.total}>
          <span>
            Tạm tính
            {unitCount > 0 ? <span className={styles.totalCount}> · {unitCount} vé</span> : null}
          </span>
          <MoneyText amountVnd={total} strong={!promo} />
        </div>

        <div className={styles.promo}>
          {promo ? (
            <>
              <div className={styles.promoApplied}>
                <span>
                  Mã <strong>{promo.code}</strong>
                </span>
                <span className={styles.promoDiscount}>−{formatVnd(discount)}</span>
                <button
                  type="button"
                  className={styles.remove}
                  onClick={removePromo}
                  aria-label={`Bỏ mã ${promo.code}`}
                >
                  ×
                </button>
              </div>
              <div className={styles.total}>
                <span>Tổng thanh toán</span>
                <MoneyText amountVnd={total - discount} strong />
              </div>
            </>
          ) : (
            <form
              className={styles.promoForm}
              onSubmit={(event) => {
                event.preventDefault();
                void applyPromo();
              }}
            >
              <input
                className={styles.promoInput}
                value={promoInput}
                onChange={(event) => {
                  setPromoInput(event.target.value.toUpperCase());
                  setPromoError(null);
                }}
                placeholder="Mã khuyến mãi"
                aria-label="Mã khuyến mãi"
                maxLength={32}
                autoComplete="off"
                spellCheck={false}
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={!promoInput.trim() || total === 0 || checkingPromo}
                loading={checkingPromo}
              >
                Áp dụng
              </Button>
            </form>
          )}
          {promoError ? (
            <p className={styles.failure} role="alert">
              {promoError}
            </p>
          ) : null}
          {!promo && total === 0 && promoInput.trim() ? (
            <p className={styles.allowance}>Chọn vé trước rồi áp mã.</p>
          ) : null}
        </div>

        {allowance !== null ? (
          <p className={styles.allowance}>
            {unitCount > 0
              ? `Sau lựa chọn này, bạn còn mua thêm được ${remainingAfterPick} vé cho suất này`
              : `Bạn còn mua được ${allowance.remaining} vé cho suất này`}
            {allowance.used > 0 ? ` (đã mua ${allowance.used})` : ''}.
          </p>
        ) : null}

        {overAllowance ? (
          <p className={styles.failure} role="alert">
            Vượt quá số vé được mua cho suất này — bạn chỉ còn mua được {allowance?.remaining} vé.
          </p>
        ) : null}

        {failure ? (
          <p className={styles.failure} role="alert">
            {failure}
          </p>
        ) : null}

        <div className={styles.action}>
          <label className={styles.consent}>
            <input
              className={styles.consentBox}
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            <span>
              Tôi đã đọc và đồng ý với{' '}
              <Link href="/terms" target="_blank" rel="noreferrer">
                Điều khoản sử dụng
              </Link>{' '}
              và{' '}
              <Link href="/privacy" target="_blank" rel="noreferrer">
                Chính sách bảo mật
              </Link>
              , bao gồm quy định về hoàn và đổi vé.
            </span>
          </label>

          <Button
            block
            size="lg"
            onClick={() => void submit()}
            disabled={unitCount === 0 || overAllowance || submitting || !agreed}
            loading={submitting}
          >
            {submitting ? 'Đang giữ chỗ…' : 'Giữ chỗ và thanh toán'}
          </Button>
        </div>

        <p className={styles.note}>
          Sau khi bấm, chỗ được giữ cho bạn trong 10 phút — trang thanh toán có đồng hồ đếm ngược.
          Hết thời gian mà chưa thanh toán, chỗ sẽ mở lại cho người khác.
        </p>
      </aside>
    </div>
  );
}

/**
 * Một khu đang bán, đã gộp từ hai nguồn về cùng một hình dạng.
 *
 * Vé ngồi và vé đứng đến từ hai phần khác nhau của sơ đồ tồn kho — một bên là danh sách ghế, bên
 * kia là số lượng theo khu — nhưng với khách chúng là cùng một thứ: một khu, một giá, còn ngần này
 * chỗ. Gộp ở đây thì phần giao diện chỉ còn một đường, và `kind` chỉ được dùng lại đúng một lần:
 * lúc quyết định gửi vào `seatedZones` hay `standing`.
 */
interface ZoneOffer {
  zoneCode: string;
  /** Tên KHU — đúng chữ in trên sơ đồ. */
  name: string;
  /**
   * Tên hạng vé khi nó khác tên khu (vd. "FELLOW-D2" bán ở "Khu C"). Trang sự kiện in cả hai; ở
   * đây thiếu nó thì khách không nối được hạng vé đã xem với khu đang chọn.
   */
  tierName: string | null;
  kind: 'SEATED' | 'STANDING';
  priceVnd: number;
  available: number;
  /**
   * Chỗ đang có người giữ hoặc chờ thanh toán (HELD / RESERVED) — có thể quay lại nếu họ không trả
   * tiền kịp. Khu hết chỗ trống mà còn chỗ như vậy là "tạm hết vé", không phải "hết vé".
   */
  pending: number;
}

/** Trạng thái hết chỗ của một khu, để nói đúng với khách và làm mờ khu trên sơ đồ. */
export function stockOf(
  offer: Pick<ZoneOffer, 'available' | 'pending'>,
): 'held' | 'sold' | undefined {
  if (offer.available > 0) return undefined;
  return offer.pending > 0 ? 'held' : 'sold';
}

/**
 * Số khu tối đa còn hiển thị thành một danh sách phẳng.
 *
 * Dưới ngưỡng này, gom nhóm chỉ tổ làm rối: một nhà hát ba khu mà phải bấm mở ba nhóm, mỗi nhóm
 * một dòng. Trên ngưỡng thì ngược lại — nhà thi đấu 91 khu trải phẳng là một bức tường dài hơn ba
 * màn hình, và phần tóm tắt bên phải trôi mất khỏi tầm nhìn.
 */
const FLAT_LIMIT = 8;

function buildOffers(map: SeatMap | null, floorPlan: FloorPlan | null): ZoneOffer[] {
  if (!map) return [];

  const zoneNames = new Map((floorPlan?.zones ?? []).map((zone) => [zone.zoneCode, zone.name]));
  const offers: ZoneOffer[] = [];

  const seatedByZone = new Map<
    string,
    {
      available: number;
      pending: number;
      priceVnd: number;
      label: string | null;
      tierName: string | null;
    }
  >();
  for (const seat of map.seats) {
    const current = seatedByZone.get(seat.zoneCode) ?? {
      available: 0,
      pending: 0,
      priceVnd: seat.priceVnd,
      label: seat.sectionLabel ?? seat.ticketTypeName,
      tierName: seat.ticketTypeName ?? null,
    };
    if (seat.status === 'AVAILABLE') current.available += 1;
    else if (seat.status === 'HELD' || seat.status === 'RESERVED') current.pending += 1;
    seatedByZone.set(seat.zoneCode, current);
  }
  for (const [zoneCode, zone] of seatedByZone) {
    const name = zoneNames.get(zoneCode) ?? zone.label ?? zoneCode;
    offers.push({
      zoneCode,
      name,
      tierName: distinctTier(zone.tierName, name),
      kind: 'SEATED',
      priceVnd: zone.priceVnd,
      available: zone.available,
      pending: zone.pending,
    });
  }

  for (const zone of map.standingZones) {
    const name = zoneNames.get(zone.zoneCode) ?? zone.ticketTypeName ?? zone.zoneCode;
    offers.push({
      zoneCode: zone.zoneCode,
      name,
      tierName: distinctTier(zone.ticketTypeName ?? null, name),
      kind: 'STANDING',
      priceVnd: zone.priceVnd,
      available: zone.available,
      // Vé đứng chỉ có số còn lại, không tách được giữ chỗ với đã bán.
      pending: 0,
    });
  }

  // Đắt nhất lên đầu. Giá là thứ xếp hạng chỗ ngồi sát thực tế nhất mà dữ liệu này có: khu sát sân
  // khấu thường đắt hơn khán đài, và khách đọc bảng giá từ trên xuống.
  return offers.sort(
    (a, b) => b.priceVnd - a.priceVnd || a.zoneCode.localeCompare(b.zoneCode, 'vi'),
  );
}

/** Tên hạng vé, trừ khi nó chỉ lặp lại tên khu. */
function distinctTier(tierName: string | null, zoneName: string): string | null {
  return tierName && tierName.trim() !== zoneName.trim() ? tierName : null;
}

/** Một khu: tên, giá, số chỗ còn, và bộ đếm số lượng. */
function ZoneRow({
  offer,
  quantity,
  onChange,
  onPreview,
  color,
}: {
  offer: ZoneOffer;
  /** Màu hạng vé của khu — cùng màu khu đó trên sơ đồ. */
  color?: string;
  quantity: number;
  onChange: (next: number) => void;
  /** Có thì hiện nút "Xem góc nhìn 3D"; để trống khi khu không có trên mặt bằng. */
  onPreview?: () => void;
}) {
  const unit = offer.kind === 'SEATED' ? 'ghế' : 'chỗ';
  const stock = stockOf(offer);

  return (
    <section
      id={`zone-row-${offer.zoneCode}`}
      className={styles.zone}
      data-picked={quantity > 0 ? 'true' : undefined}
      data-stock={stock}
    >
      <header className={styles.zoneHead}>
        <div>
          <h3 className={styles.zoneName}>
            {color ? (
              <span
                className={styles.zoneSwatch}
                style={{ background: color }}
                aria-hidden="true"
              />
            ) : null}
            {offer.name}
          </h3>
          <p className={styles.zoneMeta}>
            {offer.tierName ? `${tierLabel(offer.tierName)} · ` : ''}
            {stock === undefined ? (
              `Còn ${formatNumber(offer.available)} ${unit}`
            ) : (
              <span className={styles.zoneStock} data-stock={stock}>
                {stock === 'held' ? 'Tạm hết vé' : 'Hết vé'}
              </span>
            )}
            {offer.kind === 'STANDING' ? ' · khu đứng, không đánh số' : ''}
          </p>
          {stock === 'held' ? (
            <p className={styles.zoneStockNote}>
              Có khách đang giữ chỗ cuối cùng — nếu họ không thanh toán trong 10 phút, chỗ sẽ mở
              lại.
            </p>
          ) : null}
          {onPreview ? <Venue3DZoneButton zoneName={offer.name} onClick={onPreview} /> : null}
        </div>
        <span className={styles.zonePrice}>{formatVnd(offer.priceVnd)}</span>
      </header>

      <div className={styles.quantity}>
        <button
          type="button"
          className={styles.quantityButton}
          onClick={() => onChange(quantity - 1)}
          disabled={quantity === 0}
          aria-label={`Bớt một vé ${offer.name}`}
        >
          −
        </button>
        <span className={styles.quantityValue} aria-live="polite">
          {quantity}
        </span>
        <button
          type="button"
          className={styles.quantityButton}
          onClick={() => onChange(quantity + 1)}
          // Chặn theo số còn lại: gửi lên một con số chắc chắn bị từ chối chỉ để nhận lỗi.
          disabled={quantity >= offer.available}
          aria-label={`Thêm một vé ${offer.name}`}
        >
          +
        </button>
        {quantity > 0 ? (
          <span className={styles.quantitySubtotal}>= {formatVnd(offer.priceVnd * quantity)}</span>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Câu cho người dùng lấy từ TỪ ĐIỂN LỖI, không lấy từ `ApiError.detail`.
 *
 * Bản trước đọc thẳng `detail` với giả định "backend đã trả tiếng Việt sẵn". Giả định đó ngược với
 * quy ước của chính hệ thống — `ui/errors.ts` mở đầu bằng: *backend trả `detail` bằng tiếng Anh để
 * ghi log; câu chữ cho người dùng nằm ở đây*. Hậu quả nhìn thấy trên màn hình thật: một khách Việt
 * bấm giữ chỗ và nhận về **"Sales window is closed"**.
 *
 * `errorMessage` còn chèn được số liệu từ `meta` — "còn được mua 2 vé" thay vì một câu chung chung.
 */
function messageOf(error: unknown): string {
  if (error instanceof ApiError) {
    return errorMessage(error);
  }
  return 'Không giữ được chỗ vừa chọn. Số chỗ còn trống đã được làm mới, mời bạn chọn lại.';
}
