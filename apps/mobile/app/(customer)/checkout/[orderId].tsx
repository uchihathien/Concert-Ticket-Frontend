import { ApiError, cancelOrder, getOrder, type Order } from '@nexaticket/ts-sdk';
import { errorMessage } from '@nexaticket/ui/errors';
import { formatVnd } from '@nexaticket/ui/format';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';

export default function CheckoutScreen() {
  const { orderId, orderNumber } = useLocalSearchParams<{ orderId: string; orderNumber?: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState(false);
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const orderStatus = useRef<Order['status'] | null>(null);

  useEffect(() => {
    let active = true;
    let requesting = false;
    const load = async () => {
      if (requesting || (orderStatus.current !== null && orderStatus.current !== 'AWAITING_PAYMENT')) return;
      requesting = true;
      try {
        const fresh = await getOrder(api, orderId);
        if (active) {
          orderStatus.current = fresh.status;
          setOrder(fresh);
          setFailure(false);
        }
      } catch {
        if (active && orderStatus.current === null) setFailure(true);
      } finally {
        requesting = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = setInterval(() => void load(), 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [orderId, reload]);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const remainingMs = now > 0 && order?.paymentExpiresAt ? Math.max(0, new Date(order.paymentExpiresAt).getTime() - now) : 0;
  const remainingMinutes = Math.floor(remainingMs / 60_000);
  const remainingSeconds = Math.floor((remainingMs % 60_000) / 1000);

  async function openPayment() {
    if (!order?.checkoutUrl) return;
    await WebBrowser.openBrowserAsync(order.checkoutUrl);
    setReload((value) => value + 1);
  }

  function confirmCancel() {
    Alert.alert('Huỷ đơn hàng?', 'Các ghế đang giữ sẽ được trả lại cho người khác.', [
      { text: 'Giữ đơn', style: 'cancel' },
      { text: 'Huỷ đơn', style: 'destructive', onPress: () => void doCancel() },
    ]);
  }

  async function doCancel() {
    setCancelling(true);
    try {
      await cancelOrder(api, orderId);
      orderStatus.current = null;
      setReload((value) => value + 1);
    } catch (error) {
      Alert.alert('Chưa huỷ được đơn', error instanceof ApiError ? errorMessage(error) : 'Vui lòng thử lại.');
    } finally {
      setCancelling(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backGlyph}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Thanh toán</Text>
        <View style={styles.backButton} />
      </View>

      {loading && !order ? (
        <View style={styles.centerState}><ActivityIndicator color="#FFFFFF" size="large" /></View>
      ) : failure && !order ? (
        <View style={styles.centerState}>
          <Text style={styles.title}>Chưa tải được đơn hàng</Text>
          <Pressable onPress={() => { setLoading(true); setReload((value) => value + 1); }} style={styles.primaryButton}>
            <Text style={styles.buttonText}>Thử lại</Text>
          </Pressable>
        </View>
      ) : order ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={[styles.statusMark, order.status === 'PAID' && styles.paidMark]}>
            <Text style={styles.statusGlyph}>{order.status === 'PAID' ? '✓' : '₫'}</Text>
          </View>
          <Text style={styles.eyebrow}>ĐƠN HÀNG {order.orderNumber || orderNumber}</Text>
          <Text style={styles.title}>{statusLabel(order.status)}</Text>
          <Text style={styles.body}>{order.status === 'PAID' ? 'Thanh toán đã được xác nhận. Vé sẽ xuất hiện trong mục Vé của tôi.' : 'Hoàn tất thanh toán để xác nhận vé của bạn.'}</Text>

          <View style={styles.summary}>
            {order.discountVnd > 0 ? (
              <>
                <View style={styles.summaryRow}>
                  <Text style={styles.muted}>Tạm tính</Text>
                  <Text style={styles.summaryValue}>{formatVnd(order.subtotalVnd)}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.muted}>Khuyến mãi</Text>
                  <Text style={styles.discount}>−{formatVnd(order.discountVnd)}</Text>
                </View>
              </>
            ) : null}
            <View style={styles.summaryRow}>
              <Text style={styles.muted}>Tổng thanh toán</Text>
              <Text style={styles.amount}>{formatVnd(order.totalVnd)}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.summaryRow}>
              <Text style={styles.muted}>Mã đơn</Text>
              <Text style={styles.summaryValue}>{order.orderNumber}</Text>
            </View>
            {order.status === 'AWAITING_PAYMENT' && remainingMs > 0 ? (
              <View style={styles.summaryRow}>
                <Text style={styles.muted}>Thời gian còn lại</Text>
                <Text style={styles.countdown}>{String(remainingMinutes).padStart(2, '0')}:{String(remainingSeconds).padStart(2, '0')}</Text>
              </View>
            ) : null}
          </View>

          {order.status === 'AWAITING_PAYMENT' && order.vietQrPayload ? (
            <View style={styles.qrCard}>
              <View style={styles.qrBox}>
                <QRCode value={order.vietQrPayload} size={200} backgroundColor="#FFFFFF" color="#000000" />
              </View>
              <Text style={styles.qrHint}>Quét bằng app ngân hàng để chuyển khoản VietQR</Text>
              {order.paymentReference ? <Text style={styles.qrRef}>Nội dung: {order.paymentReference}</Text> : null}
            </View>
          ) : null}

          {order.status === 'AWAITING_PAYMENT' ? (
            order.checkoutUrl ? (
              <Pressable accessibilityRole="button" onPress={() => void openPayment()} style={styles.primaryButton}>
                <Text style={styles.buttonText}>Mở cổng thanh toán</Text>
              </Pressable>
            ) : (
              <View style={styles.notice}><Text style={styles.body}>Cổng thanh toán chưa trả về liên kết. Mã chuyển khoản: {order.paymentReference ?? 'đang cập nhật'}</Text></View>
            )
          ) : null}
          {order.status === 'AWAITING_PAYMENT' ? (
            <Pressable accessibilityRole="button" disabled={cancelling} onPress={confirmCancel} style={styles.secondaryButton}>
              <Text style={styles.cancelText}>{cancelling ? 'Đang huỷ…' : 'Huỷ đơn hàng'}</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.secondaryButton}>
            <Text style={styles.secondaryText}>Về trang khám phá</Text>
          </Pressable>
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

function statusLabel(status: Order['status']) {
  switch (status) {
    case 'PAID': return 'Đã thanh toán';
    case 'AWAITING_PAYMENT': return 'Chờ thanh toán';
    case 'EXPIRED': return 'Đơn đã hết hạn';
    case 'CANCELLED': return 'Đơn đã hủy';
    case 'REFUNDED': return 'Đã hoàn tiền';
    case 'MANUAL_REVIEW': return 'Đang được kiểm tra';
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090909' },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#262626' },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backGlyph: { color: '#FFFFFF', fontSize: 36, fontFamily: 'Inter_400Regular', lineHeight: 40 },
  headerTitle: { color: '#FFFFFF', fontSize: 14, fontFamily: 'Inter_700Bold' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 28 },
  statusMark: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#1C1C1C', marginBottom: 22 },
  paidMark: { backgroundColor: '#1F4C37' },
  statusGlyph: { color: '#FFFFFF', fontSize: 27, fontFamily: 'Inter_900Black' },
  eyebrow: { color: '#FFFFFF', fontSize: 10, fontFamily: 'Inter_900Black', letterSpacing: 1.2 },
  title: { color: '#FFFFFF', fontSize: 26, fontFamily: 'Inter_900Black', marginTop: 7 },
  body: { color: '#999999', fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 20, marginTop: 8 },
  summary: { padding: 17, marginTop: 25, marginBottom: 18, borderRadius: 13, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingVertical: 8 },
  muted: { color: '#999999', fontSize: 12, fontFamily: 'Inter_400Regular' },
  amount: { color: '#FFFFFF', fontSize: 16, fontFamily: 'Inter_900Black' },
  summaryValue: { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter_700Bold' },
  countdown: { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_900Black' },
  divider: { height: 1, backgroundColor: '#262626', marginVertical: 7 },
  primaryButton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
  buttonText: { color: '#000000', fontSize: 14, fontFamily: 'Inter_900Black' },
  secondaryButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 9 },
  secondaryText: { color: '#CCCCCC', fontSize: 13, fontFamily: 'Inter_700Bold' },
  discount: { color: '#4ADE80', fontSize: 12, fontFamily: 'Inter_700Bold' },
  qrCard: { alignItems: 'center', gap: 8, padding: 16, marginBottom: 16, borderRadius: 13, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  qrBox: { padding: 12, borderRadius: 12, backgroundColor: '#FFFFFF' },
  qrHint: { color: '#999999', fontSize: 12, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  qrRef: { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter_700Bold' },
  cancelText: { color: '#FF8A80', fontSize: 13, fontFamily: 'Inter_700Bold' },
  notice: { padding: 14, borderRadius: 10, backgroundColor: '#1C1C1C' },
});