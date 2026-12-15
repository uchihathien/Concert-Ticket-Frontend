import { getPublicFloorPlan, type FloorPlan, type PublicEventDetail } from '@nexaticket/ts-sdk';
import { formatVnd } from '@nexaticket/ui/format';
import { tierLabel } from '@nexaticket/ui/tier-label';
import {
  extraTierLabels,
  sortedZonePrices,
  summarizeZonePrices,
  zoneColorsByPrice,
} from '@nexaticket/ui/zone-pricing';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FloorPlanPreview, type ZoneSummary } from '@/components/booking/FloorPlanPreview';
import { ZoomableMapImage } from '@/components/map/ZoomableMapImage';
import { publicApi } from '@/lib/api';

/**
 * Khối "Sơ đồ chỗ và giá vé" của trang chi tiết sự kiện — bản mobile của `EventSeatMapPreview`
 * trên web, dùng chung logic giá/màu qua `@nexaticket/ui/zone-pricing` nên bảng giá, thứ tự khu,
 * nhãn hạng vé và màu từng khu trùng với web.
 *
 * Khác web: không có "Góc nhìn 3D" (three.js không chạy trên React Native).
 *
 * Không có ô báo lỗi: sơ đồ là thông tin thêm, sự kiện chưa khai hình học vẫn bán vé bình thường.
 */
export function EventSeatMapSection({
  event,
  imageUrl,
  onBook,
  onChooseSession,
  onGestureActive,
}: {
  event: PublicEventDetail;
  /** Ảnh sơ đồ của ban tổ chức (đã chuyển thành URL đầy đủ), nếu có. */
  imageUrl?: string;
  /** Vào trang chọn vé của một suất, có thể kèm khu đã chọn sẵn. */
  onBook: (sessionId: string, zoneCode?: string) => void;
  /** Có nhiều suất: đưa khách tới danh sách suất diễn để chọn. */
  onChooseSession: () => void;
  onGestureActive?: (active: boolean) => void;
}) {
  // Kết quả gắn với đúng slug đã hỏi: đổi sự kiện thì tự về "đang tải", khỏi setState trong effect.
  const [loaded, setLoaded] = useState<{ slug: string; plan: FloorPlan | null } | null>(null);
  const planState = loaded?.slug !== event.slug ? 'loading' : loaded.plan ? 'ready' : 'failed';
  const floorPlan = planState === 'ready' ? loaded!.plan : null;
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const slug = event.slug;
    getPublicFloorPlan(publicApi, slug)
      .then((plan) => {
        if (active) setLoaded({ slug, plan });
      })
      .catch(() => {
        if (active) setLoaded({ slug, plan: null });
      });
    return () => {
      active = false;
    };
  }, [event.slug]);

  const priceByZone = useMemo(() => summarizeZonePrices(event.sessions), [event.sessions]);
  const zones = sortedZonePrices(priceByZone);
  const standingOnly = floorPlan?.zones.every((zone) => zone.kind === 'STANDING') ?? false;
  const drawsPlan = !imageUrl && floorPlan !== null && floorPlan.zones.length > 0 && !standingOnly;
  // Ảnh của ban tổ chức tự tô màu theo ý họ; không biết màu nào là hạng nào nên không hiện chấm màu.
  const zoneColors = useMemo(
    () => (drawsPlan && floorPlan ? zoneColorsByPrice(floorPlan.zones, priceByZone) : new Map<string, string>()),
    [drawsPlan, floorPlan, priceByZone],
  );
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
  const summaries = useMemo(
    () => new Map<string, ZoneSummary>([...priceByZone.entries()].map(([code, price]) => [code, { name: price.name }])),
    [priceByZone],
  );

  if (event.sessions.length === 0) return null;
  if (!imageUrl && planState === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }
  if (!imageUrl && (planState === 'failed' || !floorPlan || floorPlan.zones.length === 0)) return null;
  if (zones.length === 0 && !imageUrl) return null;

  const toggle = (code: string) => setPicked((prev) => (prev === code ? null : code));
  const pickedPrice = drawsPlan && picked ? priceByZone.get(picked) : undefined;
  const sessionsWithZone = pickedPrice
    ? event.sessions.filter((session) => session.tiers.some((tier) => tier.zoneCode === picked))
    : [];
  const onlySession = event.sessions.length === 1 ? event.sessions[0] : undefined;

  const cta = pickedPrice
    ? {
        label: sessionsWithZone.length === 1 ? `Chọn vé ${pickedPrice.name}` : 'Chọn suất diễn để mua',
        onPress: () =>
          sessionsWithZone.length === 1 ? onBook(sessionsWithZone[0]!.id, picked!) : onChooseSession(),
      }
    : {
        label: 'Đặt vé ngay',
        onPress: () => (onlySession ? onBook(onlySession.id) : onChooseSession()),
      };

  return (
    <View style={styles.block}>
      <Text style={styles.title}>Sơ đồ chỗ và giá vé</Text>
      <Text style={styles.note}>Giá theo từng khu, gộp qua mọi suất diễn.</Text>

      {imageUrl ? (
        <ZoomableMapImage uri={imageUrl} onGestureActive={onGestureActive} />
      ) : drawsPlan && floorPlan ? (
        <FloorPlanPreview
          plan={floorPlan}
          seats={[]}
          zoneSummaries={summaries}
          selected={new Set(picked ? [picked] : [])}
          onSelectZone={toggle}
          zoneColors={zoneColors}
          captions={captions}
          onGestureActive={onGestureActive}
        />
      ) : null}

      {zones.length > 0 ? (
        <View accessibilityLabel="Hạng vé" style={styles.prices}>
          {zones.map(([zoneCode, price]) => {
            const color = zoneColors.get(zoneCode);
            const extra = extraTierLabels(price);
            const selected = drawsPlan && picked === zoneCode;
            const amount =
              price.min === price.max ? formatVnd(price.min) : `${formatVnd(price.min)} – ${formatVnd(price.max)}`;
            const body = (
              <>
                <View style={styles.zoneName}>
                  <View style={styles.zoneTitleRow}>
                    {color ? <View style={[styles.swatch, { backgroundColor: color }]} /> : null}
                    <Text style={styles.zoneTitle}>{price.name}</Text>
                  </View>
                  {extra.length > 0 ? <Text style={styles.zoneExtra}>{extra.map(tierLabel).join(' · ')}</Text> : null}
                </View>
                <Text style={styles.zonePrice}>{amount}</Text>
              </>
            );
            return drawsPlan ? (
              <Pressable
                key={zoneCode}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => toggle(zoneCode)}
                style={[styles.priceRow, selected && styles.priceRowSelected]}
              >
                {body}
              </Pressable>
            ) : (
              <View key={zoneCode} style={styles.priceRow}>
                {body}
              </View>
            );
          })}
        </View>
      ) : null}

      {drawsPlan && !picked ? <Text style={styles.hint}>Bấm một khu trên sơ đồ hoặc ở bảng giá để chọn.</Text> : null}

      <Pressable
        accessibilityRole="button"
        onPress={cta.onPress}
        style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
      >
        <Text style={styles.ctaText}>{cta.label}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { minHeight: 120, alignItems: 'center', justifyContent: 'center', marginTop: 28 },
  block: { marginTop: 28, marginBottom: 12, gap: 12 },
  title: { color: '#FFFFFF', fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  note: { color: '#999999', fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: -6 },
  prices: { borderRadius: 12, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414', overflow: 'hidden' },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#262626',
  },
  priceRowSelected: { backgroundColor: '#262626' },
  zoneName: { flex: 1, gap: 3 },
  zoneTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  zoneTitle: { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_700Bold', flexShrink: 1 },
  zoneExtra: { color: '#999999', fontSize: 11, fontFamily: 'Inter_400Regular' },
  zonePrice: { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_800ExtraBold' },
  hint: { color: '#999999', fontSize: 12, fontFamily: 'Inter_400Regular' },
  cta: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFFFF' },
  ctaPressed: { opacity: 0.85 },
  ctaText: { color: '#000000', fontSize: 14, fontFamily: 'Inter_800ExtraBold' },
});
