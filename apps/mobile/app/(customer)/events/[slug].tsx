import { getPublicEvent, type PublicEventDetail } from '@nexaticket/ts-sdk';
import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { publicApi } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { resolveMediaUrl } from '@/lib/media-url';
import { SaveEventButton } from '@/components/SaveEventButton';
import { EventSeatMapSection } from '@/components/EventSeatMapSection';
import { formatVnd } from '@nexaticket/ui/format';

export default function EventDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { signedIn } = useMobileAuth();
  const [event, setEvent] = useState<PublicEventDetail | null>(null);
  const [selectedSession, setSelectedSession] = useState<string | null>(null);
  const [error, setError] = useState(false);
  /** Đang kéo/chụm trên sơ đồ thì khoá cuộn trang, để cử chỉ không bị ScrollView giành mất. */
  const [mapGesture, setMapGesture] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const sessionsY = useRef(0);

  useEffect(() => {
    let active = true;
    getPublicEvent(publicApi, slug)
      .then((detail) => {
        if (active) setEvent(detail);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  if (error) {
    return (
      <SafeAreaView style={styles.screen}>
        <Header />
        <View style={styles.centerState}>
          <Text style={styles.stateTitle}>Không tải được sự kiện</Text>
          <Text style={styles.muted}>Sự kiện có thể đã kết thúc hoặc máy chủ đang bận.</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!event) {
    return (
      <SafeAreaView style={styles.screen}>
        <Header />
        <View style={styles.centerState}>
          <ActivityIndicator color="#FFFFFF" size="large" />
          <Text style={styles.muted}>Đang tải thông tin sự kiện...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const currentSession = event.sessions.find((session) => session.id === selectedSession);
  const openBooking = (sessionId: string, zone?: string) => {
    if (!signedIn) {
      router.push('/login');
      return;
    }
    router.push({
      pathname: '/booking/[sessionId]',
      params: {
        sessionId,
        eventSlug: event.slug,
        eventTitle: event.title,
        seatMapImageUrl: resolveMediaUrl(event.seatMapImageUrl) ?? '',
        ...(zone ? { zone } : {}),
      },
    });
  };
  const fromPrice = currentSession?.tiers.length
    ? Math.min(...currentSession.tiers.map((tier) => tier.priceVnd))
    : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Header />
      <ScrollView
        ref={scrollRef}
        scrollEnabled={!mapGesture}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          {event.posterUrl ? (
            <Image source={{ uri: resolveMediaUrl(event.posterUrl) }} resizeMode="cover" style={styles.heroImage} />
          ) : (
            <View style={styles.heroFallback}>
              <Text style={styles.heroKicker}>{event.category.replaceAll('-', ' ')}</Text>
              <Text numberOfLines={3} style={styles.heroFallbackTitle}>{event.title}</Text>
            </View>
          )}
          <SaveEventButton slug={event.slug} title={event.title} size="lg" />
        </View>

        <Text style={styles.category}>{event.category.replaceAll('-', ' ').toUpperCase()}</Text>
        <Text style={styles.title}>{event.title}</Text>
        <View style={styles.infoRow}>
          <SymbolView name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' }} tintColor="#FFFFFF" size={17} />
          <Text style={styles.infoText}>{[event.venueName, event.city].filter(Boolean).join(' · ') || 'Địa điểm sẽ được cập nhật'}</Text>
        </View>

        {event.summary ? <Text style={styles.summary}>{event.summary}</Text> : null}

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: '/assistant', params: { eventSlug: event.slug, eventTitle: event.title } })
          }
          style={({ pressed }) => [styles.askButton, pressed && styles.askPressed]}
        >
          <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} tintColor="#FFFFFF" size={16} />
          <Text style={styles.askText}>Hỏi trợ lý về sự kiện này</Text>
        </Pressable>

        <View style={styles.sectionHead} onLayout={(e) => (sessionsY.current = e.nativeEvent.layout.y)}>
          <Text style={styles.sectionTitle}>Chọn suất diễn</Text>
          <Text style={styles.muted}>{event.sessions.length} suất</Text>
        </View>

        {event.sessions.length === 0 ? (
          <View style={styles.emptySession}>
            <Text style={styles.muted}>Chưa có suất diễn được mở bán.</Text>
          </View>
        ) : (
          event.sessions.map((session) => {
            const sales = salesState(session);
            const selected = selectedSession === session.id;
            const start = new Date(session.startsAt);
            const sessionPrice = session.tiers.length
              ? Math.min(...session.tiers.map((tier) => tier.priceVnd))
              : null;
            return (
              <Pressable
                key={session.id}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: sales !== 'open' }}
                disabled={sales !== 'open'}
                onPress={() => setSelectedSession(session.id)}
                style={[styles.session, selected && styles.sessionSelected, sales !== 'open' && styles.sessionDisabled]}>
                <View style={styles.sessionDate}>
                  <Text style={styles.sessionDay}>{new Intl.DateTimeFormat('vi-VN', { day: '2-digit' }).format(start)}</Text>
                  <Text style={styles.sessionMonth}>{new Intl.DateTimeFormat('vi-VN', { month: 'short' }).format(start)}</Text>
                </View>
                <View style={styles.sessionInfo}>
                  <Text style={styles.sessionTime}>{new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(start)}</Text>
                  <Text style={styles.muted}>
                    {sales === 'upcoming'
                      ? `Mở bán ${formatSalesTime(session.salesOpenAt)}`
                      : sales === 'closed'
                        ? 'Đã đóng bán'
                        : event.venueName ?? event.city ?? 'Địa điểm sẽ cập nhật'}
                  </Text>
                </View>
                <Text style={styles.price}>{sessionPrice === null ? '—' : formatVnd(sessionPrice)}</Text>
              </Pressable>
            );
          })
        )}

        <EventSeatMapSection
          event={event}
          imageUrl={resolveMediaUrl(event.seatMapImageUrl) || undefined}
          onBook={openBooking}
          onChooseSession={() => scrollRef.current?.scrollTo({ y: Math.max(0, sessionsY.current - 8), animated: true })}
          onGestureActive={setMapGesture}
        />

        {event.description ? (
          <>
            <Text style={styles.sectionTitle}>Về sự kiện</Text>
            <Text style={styles.description}>{event.description}</Text>
          </>
        ) : null}
      </ScrollView>
      <View style={styles.bottomAction}>
        <View>
          <Text style={styles.muted}>Giá vé từ</Text>
          <Text style={styles.priceLarge}>{fromPrice === null ? 'Chọn suất diễn' : formatVnd(fromPrice)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !currentSession }}
          disabled={!currentSession}
          onPress={() => {
            if (currentSession) openBooking(currentSession.id);
          }}
          style={[styles.continueButton, !currentSession && styles.continueDisabled]}>
          <Text style={styles.continueText}>{signedIn ? 'Chọn vé' : 'Đăng nhập để mua'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/** Cùng điều kiện với inventory `SessionInventory.isSalesOpenAt`: mở từ salesOpenAt, đóng tại salesCloseAt. */
function salesState(session: { salesOpenAt: string | null; salesCloseAt: string | null }, now = Date.now()) {
  if (session.salesOpenAt && now < Date.parse(session.salesOpenAt)) return 'upcoming';
  if (session.salesCloseAt && now >= Date.parse(session.salesCloseAt)) return 'closed';
  return 'open';
}

function formatSalesTime(value: string | null) {
  if (!value) return '';
  return new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(value));
}

function Header() {
  return (
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => router.back()} style={styles.backButton}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor="#FFFFFF" size={20} />
      </Pressable>
      <Text style={styles.headerTitle}>Chi tiết sự kiện</Text>
      <View style={styles.backButton} />
    </View>
  );
}


const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090909' },
  header: { height: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18 },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: '#FFFFFF', fontSize: 14, fontFamily: 'Inter_700Bold' },
  content: { paddingHorizontal: 18, paddingBottom: 26 },
  hero: { width: '100%', aspectRatio: 1.7, overflow: 'hidden', borderRadius: 16, marginTop: 5, marginBottom: 21, backgroundColor: '#141414' },
  heroImage: { width: '100%', height: '100%' },
  heroFallback: { flex: 1, justifyContent: 'flex-end', padding: 21, backgroundColor: '#44272A' },
  heroKicker: { color: '#FFFFFF', fontSize: 11, fontFamily: 'Inter_800ExtraBold', textTransform: 'uppercase' },
  heroFallbackTitle: { color: '#FFF8EB', fontSize: 28, fontFamily: 'Inter_900Black', marginTop: 8 },
  category: { color: '#FFFFFF', fontSize: 10, fontFamily: 'Inter_800ExtraBold', letterSpacing: 1.2 },
  title: { color: '#FFFFFF', fontSize: 26, lineHeight: 32, fontFamily: 'Inter_800ExtraBold', marginTop: 7 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 13 },
  infoText: { color: '#CCCCCC', fontSize: 12, fontFamily: 'Inter_400Regular', flex: 1 },
  summary: { color: '#CCCCCC', fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 21, marginTop: 17 },
  askButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 42, marginTop: 16, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: '#333333' },
  askPressed: { borderColor: '#FFFFFF' },
  askText: { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_800ExtraBold' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 28, marginBottom: 12 },
  sectionTitle: { color: '#FFFFFF', fontSize: 17, fontFamily: 'Inter_800ExtraBold', marginBottom: 12 },
  muted: { color: '#999999', fontSize: 12, fontFamily: 'Inter_400Regular' },
  emptySession: { minHeight: 70, justifyContent: 'center', padding: 15, borderRadius: 12, borderWidth: 1, borderColor: '#262626' },
  session: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 13, padding: 12, marginBottom: 9, borderRadius: 12, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  sessionSelected: { borderColor: '#FFFFFF' },
  sessionDisabled: { opacity: 0.45 },
  sessionDate: { width: 46, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#1C1C1C' },
  sessionDay: { color: '#FFFFFF', fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  sessionMonth: { color: '#999999', fontSize: 10, fontFamily: 'Inter_400Regular', textTransform: 'uppercase' },
  sessionInfo: { flex: 1, gap: 5 },
  sessionTime: { color: '#FFFFFF', fontSize: 14, fontFamily: 'Inter_700Bold' },
  price: { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter_800ExtraBold' },
  description: { color: '#CCCCCC', fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 21, marginTop: 2 },
  bottomAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 13, paddingBottom: 16, borderTopWidth: 1, borderTopColor: '#262626', backgroundColor: '#141414' },
  priceLarge: { color: '#FFFFFF', fontSize: 16, fontFamily: 'Inter_800ExtraBold', marginTop: 3 },
  continueButton: { minHeight: 48, minWidth: 142, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
  continueDisabled: { backgroundColor: '#333333' },
  continueText: { color: '#000000', fontSize: 14, fontFamily: 'Inter_800ExtraBold' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  stateTitle: { color: '#FFFFFF', fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
});