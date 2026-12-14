import { ApiError, cancelOrder, listMyOrders, type Order, type OrderStatus } from '@nexaticket/ts-sdk';
import { errorMessage } from '@nexaticket/ui/errors';
import { formatVnd } from '@nexaticket/ui/format';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/ScreenHeader';
import { api } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { formatSessionTime, loadSessionIndex, type SessionIndex } from '@/lib/session-index';

type Filter = 'paid' | 'all';

const STATUS: Record<OrderStatus, { label: string; color: string; background: string }> = {
  PAID: { label: 'Đã thanh toán', color: '#4ADE80', background: 'rgba(74,222,128,0.14)' },
  AWAITING_PAYMENT: { label: 'Chờ thanh toán', color: '#E0A33E', background: 'rgba(224,163,62,0.14)' },
  EXPIRED: { label: 'Quá hạn', color: '#999999', background: 'rgba(153,153,153,0.12)' },
  CANCELLED: { label: 'Đã huỷ', color: '#999999', background: 'rgba(153,153,153,0.12)' },
  REFUNDED: { label: 'Đã hoàn tiền', color: '#8AB4F8', background: 'rgba(138,180,248,0.14)' },
  MANUAL_REVIEW: { label: 'Đang xử lý', color: '#FF8A80', background: 'rgba(255,140,121,0.14)' },
};

/**
 * Đơn hàng của tôi. Mặc định chỉ hiện đơn ĐÃ THANH TOÁN — thứ người ta mở màn này để xem; "Tất
 * cả" thêm đơn chờ thanh toán, quá hạn, đã huỷ. Tên sự kiện tra từ suất diễn (session-index).
 */
export default function OrdersScreen() {
  const { ready, signedIn } = useMobileAuth();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [index, setIndex] = useState<SessionIndex>({});
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>('paid');
  const [refreshing, setRefreshing] = useState(false);

  const fetchAll = useCallback(
    (force = false) => Promise.all([listMyOrders(api, { limit: 100 }), loadSessionIndex(force)]),
    [],
  );

  const load = useCallback(async (force = false) => {
    try {
      const [list, sessions] = await fetchAll(force);
      setOrders(list);
      setIndex(sessions);
      setError(false);
    } catch {
      setError(true);
      setOrders((current) => current ?? []);
    }
  }, [fetchAll]);

  useEffect(() => {
    if (!ready || !signedIn) return;
    let active = true;
    fetchAll()
      .then(([list, sessions]) => {
        if (!active) return;
        setOrders(list);
        setIndex(sessions);
        setError(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setOrders([]);
      });
    return () => { active = false; };
  }, [ready, signedIn, fetchAll]);

  const visible = useMemo(
    () => (orders ?? []).filter((order) => filter === 'all' || order.status === 'PAID'),
    [orders, filter],
  );
  const paidCount = (orders ?? []).filter((order) => order.status === 'PAID').length;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Đơn hàng của tôi" />
      {!signedIn ? (
        <Empty title="Cần đăng nhập" detail="Đăng nhập để xem đơn hàng của bạn." />
      ) : orders === null ? (
        <View style={styles.center}><ActivityIndicator color="#FFFFFF" /></View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(order) => order.id}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor="#FFFFFF" colors={['#FFFFFF']} onRefresh={() => { setRefreshing(true); void load(true).finally(() => setRefreshing(false)); }} />}
          ListHeaderComponent={
            <View style={styles.filters}>
              <Chip label={`Đã thanh toán · ${paidCount}`} active={filter === 'paid'} onPress={() => setFilter('paid')} />
              <Chip label={`Tất cả · ${orders.length}`} active={filter === 'all'} onPress={() => setFilter('all')} />
            </View>
          }
          ListEmptyComponent={
            error ? (
              <Empty title="Không tải được đơn hàng" detail="Kiểm tra kết nối rồi kéo xuống để tải lại." />
            ) : (
              <Empty
                title={filter === 'paid' ? 'Chưa có đơn đã thanh toán' : 'Chưa có đơn hàng nào'}
                detail="Đơn sẽ xuất hiện ở đây sau khi bạn giữ chỗ và thanh toán."
              />
            )
          }
          renderItem={({ item }) => <OrderCard order={item} info={index[item.eventSessionId]} onCancelled={() => void load()} />}
        />
      )}
    </SafeAreaView>
  );
}

function OrderCard({ order, info, onCancelled }: { order: Order; info: SessionIndex[string] | undefined; onCancelled: () => void }) {
  const status = STATUS[order.status] ?? STATUS.EXPIRED;
  const tickets = order.items.length;
  const [cancelling, setCancelling] = useState(false);

  function confirmCancel() {
    Alert.alert('Huỷ đơn hàng?', `Đơn ${order.orderNumber} sẽ bị huỷ và ghế được trả lại.`, [
      { text: 'Giữ đơn', style: 'cancel' },
      {
        text: 'Huỷ đơn',
        style: 'destructive',
        onPress: () => {
          setCancelling(true);
          cancelOrder(api, order.id)
            .then(onCancelled)
            .catch((error: unknown) => Alert.alert('Chưa huỷ được đơn', error instanceof ApiError ? errorMessage(error) : 'Vui lòng thử lại.'))
            .finally(() => setCancelling(false));
        },
      },
    ]);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Đơn ${order.orderNumber}, ${status.label}`}
      onPress={() => router.push({ pathname: '/checkout/[orderId]', params: { orderId: order.id, orderNumber: order.orderNumber } })}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardTop}>
        <Text numberOfLines={2} style={styles.event}>{info?.eventTitle ?? 'Sự kiện'}</Text>
        <Text style={[styles.status, { color: status.color, backgroundColor: status.background }]}>{status.label}</Text>
      </View>
      {info ? (
        <Text style={styles.meta}>{formatSessionTime(info.startsAt)}{info.venueName ? ` · ${info.venueName}` : ''}</Text>
      ) : null}
      <View style={styles.divider} />
      <View style={styles.cardBottom}>
        <View>
          <Text style={styles.orderNo}>{order.orderNumber}</Text>
          <Text style={styles.small}>
            {tickets} vé{order.paidAt ? ` · trả lúc ${new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(order.paidAt))}` : ''}
          </Text>
        </View>
        <Text style={styles.total}>{formatVnd(order.totalVnd)}</Text>
      </View>
      {order.status === 'AWAITING_PAYMENT' ? (
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/checkout/[orderId]', params: { orderId: order.id, orderNumber: order.orderNumber } })} style={styles.payButton}>
            <Text style={styles.payText}>Thanh toán</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={cancelling} onPress={confirmCancel} style={styles.cancelButton}>
            <Text style={styles.cancelText}>{cancelling ? 'Đang huỷ…' : 'Huỷ đơn'}</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.small}>{detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090909' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  chip: { minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: '#262626' },
  chipActive: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  chipText: { color: '#CCCCCC', fontSize: 13, fontFamily: 'Inter_700Bold' },
  chipTextActive: { color: '#000000' },
  card: { padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  cardPressed: { backgroundColor: '#1C1C1C' },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  event: { flex: 1, color: '#FFFFFF', fontSize: 16, fontFamily: 'Inter_800ExtraBold' },
  status: { overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, fontSize: 12, fontFamily: 'Inter_700Bold' },
  meta: { color: '#999999', fontSize: 13, fontFamily: 'Inter_400Regular', marginTop: 6 },
  divider: { height: 1, backgroundColor: '#262626', marginVertical: 12 },
  cardBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  orderNo: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', fontFamily: 'Menlo' },
  small: { color: '#999999', fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 3, lineHeight: 18 },
  total: { color: '#FFFFFF', fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  payButton: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFFFF' },
  payText: { color: '#000000', fontSize: 13, fontFamily: 'Inter_800ExtraBold' },
  cancelButton: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#262626' },
  cancelText: { color: '#FF8A80', fontSize: 13, fontFamily: 'Inter_700Bold' },
  empty: { padding: 20, borderRadius: 14, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414', gap: 4 },
  emptyTitle: { color: '#FFFFFF', fontSize: 15, fontFamily: 'Inter_800ExtraBold' },
});
