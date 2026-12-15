import {
  ApiError,
  SEAT_MAP_POLL_MS,
  SEAT_MAP_SAFETY_POLL_MS,
  checkPromotion,
  fetchSeatMap,
  getPublicFloorPlan,
  newIdempotencyKey,
  placeHold,
  placeOrder,
  realtimeUrlFromApi,
  seatPositionsFitFloorPlan,
  subscribeSeatAvailability,
  type FloorPlan,
  type HoldCreated,
  type SeatMap,
  type StandingLine,
} from '@nexaticket/ts-sdk';
import { errorMessage as sharedErrorMessage } from '@nexaticket/ui/errors';
import { formatVnd } from '@nexaticket/ui/format';
import { tierLabel } from '@nexaticket/ui/tier-label';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FloorPlanPreview, SEAT_COLORS, type ZoneSummary } from '@/components/booking/FloorPlanPreview';
import { ZoomableMapImage } from '@/components/map/ZoomableMapImage';
import { api, publicApi } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { resolveMediaUrl } from '@/lib/media-url';
import { privacyUrl, termsUrl } from '@/lib/web-links';

/** Gốc realtime-gateway; suy từ gốc API khi không cấu hình riêng. */
const REALTIME_URL =
  process.env.EXPO_PUBLIC_REALTIME_URL ??
  realtimeUrlFromApi(process.env.EXPO_PUBLIC_API_BASE_URL ?? (__DEV__ ? 'http://localhost:8080' : ''));

interface ZoneOffer {
  zoneCode: string;
  name: string;
  /** Tên hạng vé khi khác tên khu — cùng quy tắc với web (`distinctTier`). */
  tierName: string | null;
  kind: 'SEATED' | 'STANDING';
  priceVnd: number;
  available: number;
}

interface KeyForSelection {
  signature: string;
  key: string;
}

export default function BookingScreen() {
  const { sessionId, eventSlug, eventTitle, seatMapImageUrl, zone: initialZone } = useLocalSearchParams<{
    sessionId: string;
    eventSlug: string;
    eventTitle: string;
    seatMapImageUrl?: string;
    /** Khu chọn sẵn 1 vé khi vào trang (bấm khu trên sơ đồ ở trang sự kiện) — như `initialZone` của web. */
    zone?: string;
  }>();
  const { signedIn } = useMobileAuth();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<ZoneOffer>>(null);
  const [snapshot, setSnapshot] = useState<{ data: SeatMap; etag: string | null } | null>(null);
  const [floorPlan, setFloorPlan] = useState<FloorPlan | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    initialZone ? { [initialZone]: 1 } : {},
  );
  /** Đang kéo/chụm trên sơ đồ thì khoá cuộn danh sách, để cử chỉ không bị giành mất. */
  const [mapGesture, setMapGesture] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mapError, setMapError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  // Realtime: đang nối được thì poll thưa (30s), mất kết nối thì poll dày (5s) — cùng nhịp với web.
  const [live, setLive] = useState(false);
  // Mã khuyến mãi: chữ đang gõ, và mã Catalog đã xác nhận kèm số giảm xem trước cho tạm tính nào.
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<{ code: string; discountVnd: number; forTotal: number } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkingPromo, setCheckingPromo] = useState(false);
  const holdKey = useRef<KeyForSelection | null>(null);
  const orderKey = useRef<KeyForSelection | null>(null);
  const pendingHold = useRef<{ signature: string; result: HoldCreated } | null>(null);

  // ETag của lần tải trước sống qua các lần chạy lại effect: đổi nhịp poll hay nhận tin realtime
  // không được làm mất nó, nếu không mỗi lần tải lại là kéo lại cả sơ đồ thay vì nhận 304.
  const previousRef = useRef<typeof snapshot>(null);
  const loadRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let active = true;
    let requesting = false;

    const load = async () => {
      if (requesting) return;
      requesting = true;
      try {
        const fresh = await fetchSeatMap(publicApi, sessionId, previousRef.current);
        previousRef.current = fresh;
        if (active) {
          setSnapshot(fresh);
          setMapError(false);
        }
      } catch {
        if (active && !previousRef.current) setMapError(true);
      } finally {
        requesting = false;
        if (active) setLoading(false);
      }
    };
    loadRef.current = load;

    void load();
    const interval = setInterval(() => void load(), live ? SEAT_MAP_SAFETY_POLL_MS : SEAT_MAP_POLL_MS);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [sessionId, reload, live]);

  // Người khác giữ/mua ghế → realtime-gateway báo version mới → tải lại ngay (thường là 304).
  // Mất kết nối thì `live=false` và nhịp poll ở trên tự dày lại.
  useEffect(
    () =>
      subscribeSeatAvailability({
        baseUrl: REALTIME_URL,
        eventSessionId: sessionId,
        onChange: () => void loadRef.current(),
        onStatus: setLive,
      }),
    [sessionId],
  );

  useEffect(() => {
    let active = true;
    getPublicFloorPlan(publicApi, eventSlug)
      .then((plan) => {
        if (active) setFloorPlan(plan);
      })
      .catch(() => {
        if (active) setFloorPlan(null);
      });
    return () => {
      active = false;
    };
  }, [eventSlug]);

  const map = snapshot?.data ?? null;
  const offers = buildOffers(map, floorPlan);
  const picked = offers.filter((offer) => (quantities[offer.zoneCode] ?? 0) > 0);
  const unitCount = picked.reduce((sum, offer) => sum + quantities[offer.zoneCode], 0);
  const total = picked.reduce(
    (sum, offer) => sum + offer.priceVnd * quantities[offer.zoneCode],
    0,
  );
  const allowance = map?.purchaseAllowance ?? null;
  const overAllowance = allowance !== null && unitCount > allowance.remaining;
  /** Còn mua được bao nhiêu SAU lựa chọn đang có — cùng câu chữ với web. */
  const remainingAfterPick = allowance !== null ? Math.max(0, allowance.remaining - unitCount) : 0;
  const discount = promo ? Math.min(promo.discountVnd, total) : 0;
  /** Đã chạm giới hạn vé được mua của suất: mọi nút "+" khoá lại, như nút trên sơ đồ. */
  const atAllowance = allowance !== null && unitCount >= allowance.remaining;
  // Tên và số chỗ còn trên sơ đồ lấy từ đúng danh sách hạng vé bên dưới — hai nơi không thể lệch nhau.
  const zoneSummaries = new Map<string, ZoneSummary>(
    offers.map((offer) => [offer.zoneCode, { name: offer.name, available: offer.available }]),
  );
  const submitBlocked = signedIn && (unitCount === 0 || overAllowance || !acceptedTerms || submitting);

  // Tạm tính đổi thì số giảm cũng đổi (mã phần trăm, đơn tối thiểu): hỏi lại Catalog.
  const appliedCode = promo?.code ?? null;
  const promoTotal = promo?.forTotal ?? null;
  useEffect(() => {
    if (!appliedCode || promoTotal === total) return;
    let cancelled = false;
    const request =
      total === 0
        ? Promise.resolve(null)
        : checkPromotion(publicApi, sessionId, appliedCode, total).then((result) => ({ ...result, forTotal: total }));
    request
      .then((result) => {
        if (!cancelled) setPromo(result);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPromo(null);
        setPromoError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [appliedCode, promoTotal, total, sessionId]);

  async function applyPromo() {
    const code = promoInput.trim();
    if (!code || total === 0 || checkingPromo) return;
    setCheckingPromo(true);
    setPromoError(null);
    try {
      const result = await checkPromotion(publicApi, sessionId, code, total);
      setPromo({ ...result, forTotal: total });
    } catch (error) {
      setPromo(null);
      setPromoError(errorMessage(error));
    } finally {
      setCheckingPromo(false);
    }
  }

  function removePromo() {
    setPromo(null);
    setPromoError(null);
    setPromoInput('');
  }
  const positions = new Map(
    (map?.seats ?? [])
      .filter((seat) => seat.posX !== null && seat.posY !== null)
      .map((seat) => [seat.seatCode, { x: seat.posX as number, y: seat.posY as number }]),
  );
  const canDrawFloorPlan = Boolean(
    floorPlan && positions.size > 0 && seatPositionsFitFloorPlan(floorPlan, positions),
  );

  function updateQuantity(zoneCode: string, value: number) {
    setFailure(null);
    setQuantities((current) => ({ ...current, [zoneCode]: Math.max(0, value) }));
  }

  async function submit() {
    if (!signedIn) {
      router.push('/login');
      return;
    }
    if (!map || unitCount === 0 || overAllowance || !acceptedTerms || submitting) return;

    setSubmitting(true);
    setFailure(null);
    const signature = JSON.stringify({ sessionId, quantities });
    const holdIdempotencyKey = getKey(holdKey, signature);
    // Mã đi cùng lần đặt đơn: đổi mã là một ý định mua khác, phải có khoá khác.
    const orderIdempotencyKey = getKey(orderKey, JSON.stringify({ signature, promo: promo?.code ?? null }));
    const seatedZones: StandingLine[] = picked
      .filter((offer) => offer.kind === 'SEATED')
      .map((offer) => ({ zoneCode: offer.zoneCode, quantity: quantities[offer.zoneCode] }));
    const standing: StandingLine[] = picked
      .filter((offer) => offer.kind === 'STANDING')
      .map((offer) => ({ zoneCode: offer.zoneCode, quantity: quantities[offer.zoneCode] }));

    let hold = pendingHold.current?.signature === signature ? pendingHold.current.result : null;
    if (!hold) {
      try {
        hold = await placeHold(
          api,
          sessionId,
          {
            seatedZones: seatedZones.length ? seatedZones : undefined,
            standing: standing.length ? standing : undefined,
          },
          holdIdempotencyKey,
        );
        pendingHold.current = { signature, result: hold };
      } catch (error) {
        holdKey.current = null;
        orderKey.current = null;
        setFailure(errorMessage(error));
        setReload((value) => value + 1);
        setSubmitting(false);
        return;
      }
    }

    try {
      const order = await placeOrder(
        api,
        { holdId: hold.holdId, promotionCode: promo?.code },
        orderIdempotencyKey,
      );
      pendingHold.current = null;
      router.replace({
        pathname: '/checkout/[orderId]',
        params: {
          orderId: order.orderId,
          orderNumber: order.orderNumber,
          checkoutUrl: order.checkoutUrl ?? '',
          paymentReference: order.paymentReference,
          totalVnd: String(order.totalVnd),
        },
      });
    } catch (error) {
      // Server đã trả lời dứt khoát: saga checkout đã bù trừ và hold ở trạng thái CONVERTED, dùng lại
      // chỉ nhận HOLD_EXPIRED. Lần bấm sau phải giữ chỗ mới. Mất mạng/timeout thì giữ nguyên khoá để
      // thử lại idempotent, vì không biết server đã xử lý hay chưa.
      if (error instanceof ApiError && error.status > 0) {
        pendingHold.current = null;
        holdKey.current = null;
        orderKey.current = null;
        setReload((value) => value + 1);
      }
      // Mã bị từ chối lúc chốt đơn (vừa hết lượt/hết hạn): bỏ mã để lần bấm sau không vấp lại.
      if (error instanceof ApiError && error.code === 'PROMOTION_INVALID') setPromo(null);
      setFailure(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading && !map) {
    return (
      <SafeAreaView style={styles.screen}>
        <Header title={eventTitle} />
        <View style={styles.centerState}>
          <ActivityIndicator color="#FFFFFF" size="large" />
          <Text style={styles.muted}>Đang tải tình trạng chỗ...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (mapError || !map) {
    return (
      <SafeAreaView style={styles.screen}>
        <Header title={eventTitle} />
        <View style={styles.centerState}>
          <Text style={styles.sectionTitle}>Không tải được sơ đồ chỗ</Text>
          <Pressable onPress={() => { setLoading(true); setReload((value) => value + 1); }} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Thử lại</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Header title={eventTitle} />
      {/*
        Bàn phím mở (ô mã khuyến mãi) thì danh sách và thanh thanh toán cùng co lên, thay vì bàn phím
        che ô đang gõ. iOS đệm bằng padding; Android đổi chiều cao — cùng cách màn trợ lý đang dùng.
      */}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <FlatList
          ref={listRef}
          scrollEnabled={!mapGesture}
          style={styles.flex}
          data={offers}
          keyExtractor={(offer) => offer.zoneCode}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          // Bấm "Áp dụng" khi bàn phím đang mở phải áp mã ngay, không phải chỉ đóng bàn phím.
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          ListHeaderComponent={
            <>
              {!signedIn ? (
                <View style={styles.signInNotice}>
                  <Text style={styles.noticeText}>Đăng nhập để giữ chỗ và thanh toán.</Text>
                  <Link href="/login" asChild>
                    <Pressable><Text style={styles.noticeLink}>Đăng nhập</Text></Pressable>
                  </Link>
                </View>
              ) : null}
              <View style={styles.intro}>
                <Text style={styles.eyebrow}>CHỌN KHU VỰC</Text>
                <Text style={styles.sectionTitle}>Sơ đồ khán phòng</Text>
                <Text style={styles.muted}>Sơ đồ để xem vị trí; chọn khu và số vé bên dưới.</Text>
              </View>
              {seatMapImageUrl ? (
                <ZoomableMapImage uri={resolveMediaUrl(seatMapImageUrl) ?? seatMapImageUrl} onGestureActive={setMapGesture} />
              ) : canDrawFloorPlan && floorPlan ? (
                <FloorPlanPreview
                  plan={floorPlan}
                  seats={map.seats}
                  zoneSummaries={zoneSummaries}
                  selected={new Set(picked.map((offer) => offer.zoneCode))}
                  onGestureActive={setMapGesture}
                  onSelectZone={(zoneCode) => {
                    // Bấm khu trên sơ đồ = chọn sẵn 1 vé, như web; khu đã có vé thì giữ nguyên số lượng.
                    if (!offers.some((offer) => offer.zoneCode === zoneCode && offer.available > 0)) return;
                    if ((quantities[zoneCode] ?? 0) === 0 && !atAllowance && !submitting) updateQuantity(zoneCode, 1);
                  }}
                />
              ) : (
                <View style={styles.mapFallback}>
                  <Text style={styles.fallbackTitle}>Sơ đồ đang được cập nhật</Text>
                  <Text style={styles.muted}>Các khu và tình trạng chỗ bên dưới vẫn được cập nhật trực tiếp.</Text>
                </View>
              )}
              <View style={styles.legend}>
                <Legend color={SEAT_COLORS.AVAILABLE} label="Còn chỗ" />
                <Legend color={SEAT_COLORS.HELD} label="Đang được giữ" />
                <Legend color={SEAT_COLORS.SOLD} label="Đã bán" />
              </View>
              <View style={styles.zoneHeading}>
                <Text style={styles.sectionTitle}>Chọn khu và số vé</Text>
                <Text style={styles.muted}>{live ? 'Cập nhật trực tiếp' : 'Cập nhật mỗi 5 giây'}</Text>
              </View>
            </>
          }
          renderItem={({ item }) => (
            <ZoneCard
              offer={item}
              quantity={quantities[item.zoneCode] ?? 0}
              canAdd={!atAllowance && !submitting}
              canRemove={!submitting}
              onChange={(value) => updateQuantity(item.zoneCode, value)}
            />
          )}
          ListEmptyComponent={
            <View style={styles.mapFallback}>
              <Text style={styles.muted}>Suất diễn chưa có hạng vé nào để chọn.</Text>
            </View>
          }
          ListFooterComponent={
            <>
              <View style={styles.promo}>
                {promo ? (
                  <View style={styles.promoApplied}>
                    <Text style={styles.promoCode}>
                      Mã <Text style={styles.promoCodeStrong}>{promo.code}</Text>
                    </Text>
                    <Text style={styles.promoDiscount}>−{formatVnd(discount)}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Bỏ mã ${promo.code}`} onPress={removePromo} style={styles.promoRemove}>
                      <Text style={styles.promoRemoveText}>×</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.promoForm}>
                    <TextInput
                      value={promoInput}
                      onChangeText={(value) => {
                        setPromoInput(value.toUpperCase());
                        setPromoError(null);
                      }}
                      onSubmitEditing={() => void applyPromo()}
                      // Ô nằm cuối danh sách: chờ bàn phím mở xong rồi cuộn xuống để ô hiện trọn phía trên.
                      onFocus={() => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 250)}
                      placeholder="Mã khuyến mãi"
                      placeholderTextColor="#737373"
                      accessibilityLabel="Mã khuyến mãi"
                      autoCapitalize="characters"
                      autoCorrect={false}
                      maxLength={32}
                      returnKeyType="done"
                      style={styles.promoInput}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ disabled: !promoInput.trim() || total === 0 || checkingPromo, busy: checkingPromo }}
                      disabled={!promoInput.trim() || total === 0 || checkingPromo}
                      onPress={() => void applyPromo()}
                      style={[styles.promoButton, (!promoInput.trim() || total === 0 || checkingPromo) && styles.buttonDisabled]}>
                      <Text style={styles.promoButtonText}>{checkingPromo ? 'Đang kiểm…' : 'Áp dụng'}</Text>
                    </Pressable>
                  </View>
                )}
                {promoError ? <Text accessibilityRole="alert" style={styles.failure}>{promoError}</Text> : null}
                {!promo && total === 0 && promoInput.trim() ? <Text style={styles.allowance}>Chọn vé trước rồi áp mã.</Text> : null}
              </View>
              {allowance ? (
                <Text style={styles.allowance}>
                  {unitCount > 0
                    ? `Sau lựa chọn này, bạn còn mua thêm được ${remainingAfterPick} vé cho suất này`
                    : `Bạn còn mua được ${allowance.remaining} vé cho suất này`}
                  {allowance.used > 0 ? ` (đã mua ${allowance.used})` : ''}.
                </Text>
              ) : null}
              {overAllowance ? (
                <Text accessibilityRole="alert" style={styles.failure}>
                  Vượt quá số vé được mua cho suất này — bạn chỉ còn mua được {allowance?.remaining} vé.
                </Text>
              ) : null}
              {failure ? <Text accessibilityRole="alert" style={styles.failure}>{failure}</Text> : null}
              {atAllowance && !overAllowance && unitCount > 0 ? (
                <Text style={styles.allowance}>Bạn đã chọn đủ số vé tối đa được mua cho suất này.</Text>
              ) : null}
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: acceptedTerms }}
                onPress={() => setAcceptedTerms((value) => !value)}
                style={styles.terms}>
                <View style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}>
                  {acceptedTerms ? <Text style={styles.checkmark}>✓</Text> : null}
                </View>
                <Text style={styles.termsText}>
                  Tôi đã đọc và đồng ý với{' '}
                  <Text style={styles.termsLink} onPress={() => void Linking.openURL(termsUrl)}>
                    Điều khoản sử dụng
                  </Text>{' '}
                  và{' '}
                  <Text style={styles.termsLink} onPress={() => void Linking.openURL(privacyUrl)}>
                    Chính sách bảo mật
                  </Text>
                  , bao gồm quy định về hoàn và đổi vé.
                </Text>
              </Pressable>
              {signedIn && unitCount > 0 && !acceptedTerms ? (
                <Text style={styles.termsHint}>Đánh dấu đồng ý điều khoản để giữ chỗ.</Text>
              ) : null}
            </>
          }
        />
        {/* Thanh dưới tự cộng vùng an toàn (thanh Home của iPhone, thanh điều hướng Android). */}
        <View style={[styles.bottomBar, { paddingBottom: Math.max(12, insets.bottom) }]}>
          <View style={styles.totalBlock}>
            <Text style={styles.muted}>{promo ? 'Tổng thanh toán' : 'Tạm tính'} · {unitCount} vé</Text>
            <Text style={styles.total}>{formatVnd(total - discount)}</Text>
            {promo ? <Text style={styles.strike}>{formatVnd(total)}</Text> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: submitBlocked, busy: submitting }}
            disabled={submitBlocked}
            onPress={() => void submit()}
            style={[styles.primaryButton, styles.submitButton, submitBlocked && styles.buttonDisabled]}>
            {submitting ? <ActivityIndicator color="#000000" size="small" /> : null}
            <Text style={styles.primaryButtonText}>{submitting ? 'Đang giữ chỗ…' : signedIn ? 'Giữ chỗ và thanh toán' : 'Đăng nhập để tiếp tục'}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Header({ title }: { title: string }) {
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => router.back()} style={styles.backButton}>
        <Text style={styles.backGlyph}>‹</Text>
      </Pressable>
      <Text numberOfLines={1} style={styles.headerTitle}>{title}</Text>
      <View style={styles.backButton} />
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function ZoneCard({
  offer,
  quantity,
  canAdd,
  canRemove,
  onChange,
}: {
  offer: ZoneOffer;
  quantity: number;
  /** Sai khi đã chạm giới hạn vé của suất hoặc đang giữ chỗ — ngoài giới hạn chỗ còn của khu. */
  canAdd: boolean;
  canRemove: boolean;
  onChange: (value: number) => void;
}) {
  const removeDisabled = quantity === 0 || !canRemove;
  const addDisabled = quantity >= offer.available || !canAdd;
  const soldOut = offer.available === 0;
  return (
    <View style={[styles.zoneCard, quantity > 0 && styles.zoneCardSelected, soldOut && styles.zoneCardSoldOut]}>
      <View style={styles.zoneInfo}>
        <Text numberOfLines={2} style={styles.zoneName}>{offer.name}</Text>
        {/* Hạng vé một dòng riêng, tình trạng chỗ một dòng riêng: hạng dài không đẩy số chỗ xuống giữa câu. */}
        {offer.tierName ? <Text numberOfLines={2} style={styles.zoneMeta}>{tierLabel(offer.tierName)}</Text> : null}
        <Text style={[styles.zoneMeta, soldOut && styles.zoneSoldOut]}>
          {soldOut ? 'Đã hết chỗ' : `Còn ${offer.available} ${offer.kind === 'SEATED' ? 'ghế' : 'chỗ'}`}
          {offer.kind === 'STANDING' ? ' · khu đứng, không đánh số' : ''}
        </Text>
        <Text style={styles.zonePrice}>{formatVnd(offer.priceVnd)}</Text>
      </View>
      <View style={styles.quantityControl}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Bớt vé khu ${offer.name}`}
          accessibilityState={{ disabled: removeDisabled }}
          disabled={removeDisabled}
          hitSlop={4}
          onPress={() => onChange(quantity - 1)}
          style={[styles.stepper, removeDisabled && styles.stepperDisabled]}>
          <Text style={styles.stepperText}>−</Text>
        </Pressable>
        <Text accessibilityLabel={`${quantity} vé`} style={styles.quantity}>{quantity}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Thêm vé khu ${offer.name}`}
          accessibilityState={{ disabled: addDisabled }}
          disabled={addDisabled}
          hitSlop={4}
          onPress={() => onChange(quantity + 1)}
          style={[styles.stepper, !addDisabled && styles.stepperActive, addDisabled && styles.stepperDisabled]}>
          <Text style={[styles.stepperText, !addDisabled && styles.stepperTextActive]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

function buildOffers(map: SeatMap | null, floorPlan: FloorPlan | null): ZoneOffer[] {
  if (!map) return [];
  const names = new Map((floorPlan?.zones ?? []).map((zone) => [zone.zoneCode, zone.name]));
  const byZone = new Map<string, ZoneOffer>();
  for (const seat of map.seats) {
    const name = names.get(seat.zoneCode) ?? seat.sectionLabel ?? seat.ticketTypeName ?? seat.zoneCode;
    const offer = byZone.get(seat.zoneCode) ?? {
      zoneCode: seat.zoneCode,
      name,
      tierName: distinctTier(seat.ticketTypeName ?? null, name),
      kind: 'SEATED' as const,
      priceVnd: seat.priceVnd,
      available: 0,
    };
    if (seat.status === 'AVAILABLE') offer.available += 1;
    byZone.set(seat.zoneCode, offer);
  }
  for (const zone of map.standingZones) {
    const name = names.get(zone.zoneCode) ?? zone.ticketTypeName ?? zone.zoneCode;
    byZone.set(zone.zoneCode, {
      zoneCode: zone.zoneCode,
      name,
      tierName: distinctTier(zone.ticketTypeName ?? null, name),
      kind: 'STANDING',
      priceVnd: zone.priceVnd,
      available: zone.available,
    });
  }
  // Cùng thứ tự với web: đắt trước, cùng giá thì theo tên khu tự nhiên ("Khu 2" trước "Khu 10").
  return [...byZone.values()].sort(
    (first, second) =>
      second.priceVnd - first.priceVnd || first.name.localeCompare(second.name, 'vi', { numeric: true }),
  );
}

function distinctTier(tierName: string | null, zoneName: string): string | null {
  return tierName && tierName.trim() !== zoneName.trim() ? tierName : null;
}

function getKey(ref: { current: KeyForSelection | null }, signature: string) {
  if (!ref.current || ref.current.signature !== signature) {
    ref.current = { signature, key: newIdempotencyKey() };
  }
  return ref.current.key;
}

/**
 * Cùng từ điển lỗi với web (`@nexaticket/ui/errors`) — một mã, một câu, trên mọi nền tảng. Bản cũ
 * tự viết riêng và còn hiện câu kỹ thuật cho khách khi hết phiên ("Issuer của token Keycloak…").
 */
function errorMessage(error: unknown) {
  if (error instanceof ApiError) return sharedErrorMessage(error);
  return 'Không giữ được chỗ vừa chọn. Số chỗ còn trống đã được làm mới, mời bạn chọn lại.';
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090909' },
  flex: { flex: 1 },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#262626' },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { color: '#FFFFFF', fontSize: 36, fontFamily: 'Inter_400Regular', lineHeight: 40 },
  headerTitle: { maxWidth: '72%', color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_700Bold' },
  listContent: { paddingHorizontal: 16, paddingBottom: 28 },
  signInNotice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: 13, marginTop: 14, borderRadius: 10, backgroundColor: '#1C1C1C' },
  noticeText: { flex: 1, color: '#CCCCCC', fontSize: 12, fontFamily: 'Inter_400Regular' },
  noticeLink: { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter_800ExtraBold' },
  intro: { marginTop: 23, marginBottom: 13 },
  eyebrow: { color: '#FFFFFF', fontSize: 9, fontFamily: 'Inter_900Black', letterSpacing: 1.2, marginBottom: 5 },
  sectionTitle: { color: '#FFFFFF', fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  muted: { color: '#999999', fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 17, marginTop: 4 },
  mapFallback: { minHeight: 104, alignItems: 'center', justifyContent: 'center', padding: 16, borderRadius: 13, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  fallbackTitle: { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_700Bold' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6, marginTop: 12, marginBottom: 22 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: '#BDBDBD', fontSize: 11, fontFamily: 'Inter_400Regular' },
  zoneHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 },
  zoneCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 14, paddingHorizontal: 14, marginBottom: 10, borderRadius: 12, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  zoneCardSelected: { borderColor: '#FFFFFF', backgroundColor: '#1C1C1C' },
  zoneCardSoldOut: { opacity: 0.6 },
  zoneInfo: { flex: 1, minWidth: 0, gap: 3 },
  zoneName: { color: '#FFFFFF', fontSize: 14, fontFamily: 'Inter_800ExtraBold', lineHeight: 19 },
  zoneMeta: { color: '#999999', fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 15 },
  zoneSoldOut: { color: '#FF8A80' },
  zonePrice: { color: '#FFFFFF', fontSize: 14, fontFamily: 'Inter_800ExtraBold', marginTop: 4 },
  quantityControl: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepper: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, borderWidth: 1, borderColor: '#333333', backgroundColor: '#1C1C1C' },
  stepperActive: { borderColor: '#FFFFFF', backgroundColor: '#FFFFFF' },
  stepperDisabled: { opacity: 0.35 },
  stepperText: { color: '#FFFFFF', fontSize: 20, fontFamily: 'Inter_400Regular', lineHeight: 23 },
  stepperTextActive: { color: '#000000' },
  quantity: { minWidth: 26, color: '#FFFFFF', fontSize: 15, fontFamily: 'Inter_700Bold', textAlign: 'center', fontVariant: ['tabular-nums'] },
  allowance: { color: '#999999', fontSize: 11, fontFamily: 'Inter_400Regular', marginTop: 3 },
  failure: { color: '#FF8A80', fontSize: 12, fontFamily: 'Inter_400Regular', lineHeight: 18, marginTop: 10 },
  terms: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 18 },
  checkbox: { width: 21, height: 21, alignItems: 'center', justifyContent: 'center', borderRadius: 5, borderWidth: 1, borderColor: '#8A8A8A' },
  checkboxChecked: { borderColor: '#FFFFFF', backgroundColor: '#FFFFFF' },
  checkmark: { color: '#000000', fontSize: 14, fontFamily: 'Inter_900Black' },
  termsText: { flex: 1, color: '#999999', fontSize: 11, fontFamily: 'Inter_400Regular', lineHeight: 17 },
  termsLink: { color: '#FFFFFF', textDecorationLine: 'underline' },
  termsHint: { color: '#FBBF24', fontSize: 11, fontFamily: 'Inter_400Regular', marginTop: -8 },
  promo: { gap: 8, marginTop: 6, marginBottom: 10 },
  promoForm: { flexDirection: 'row', gap: 8 },
  promoInput: { flex: 1, minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414', color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_400Regular', letterSpacing: 0.5 },
  promoButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: '#FFFFFF' },
  promoButtonText: { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter_800ExtraBold' },
  promoApplied: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  promoCode: { flex: 1, color: '#CCCCCC', fontSize: 12, fontFamily: 'Inter_400Regular' },
  promoCodeStrong: { color: '#FFFFFF', fontFamily: 'Inter_800ExtraBold' },
  promoDiscount: { color: '#4ADE80', fontSize: 13, fontFamily: 'Inter_800ExtraBold' },
  promoRemove: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  promoRemoveText: { color: '#999999', fontSize: 18, fontFamily: 'Inter_400Regular' },
  strike: { color: '#999999', fontSize: 11, fontFamily: 'Inter_400Regular', textDecorationLine: 'line-through', marginTop: 2 },
  bottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 11, borderTopWidth: 1, borderTopColor: '#262626', backgroundColor: '#141414' },
  totalBlock: { flexShrink: 1 },
  submitButton: { flexDirection: 'row', gap: 8, borderRadius: 100, paddingHorizontal: 20 },
  total: { color: '#FFFFFF', fontSize: 15, fontFamily: 'Inter_900Black', marginTop: 3 },
  primaryButton: { minHeight: 47, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, borderRadius: 10, backgroundColor: '#FFFFFF' },
  buttonDisabled: { opacity: 0.48 },
  primaryButtonText: { color: '#000000', fontSize: 12, fontFamily: 'Inter_900Black' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 13, padding: 24 },
});