import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatClock } from '@/lib/scan-verdicts';

/**
 * Tổng kết bàn giao cuối ca — đọc to cho trưởng ca hoặc chụp màn hình gửi nhóm.
 *
 * Số liệu do server tính từ nhật ký quét của chính nhân viên trong khoảng bắt đầu → kết thúc ca,
 * kể cả lượt quét offline đã đồng bộ.
 */
export default function HandoverScreen() {
  const params = useLocalSearchParams<Record<string, string>>();
  const number = (key: string) => Number(first(params[key]) || 0);
  const pending = number('pending');

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.brand}>NEXATICKET STAFF</Text>
        <Text style={styles.title}>Bàn giao ca</Text>
        <Text style={styles.meta}>
          {first(params.eventTitle) || 'Sự kiện'} · {first(params.gateName) || 'Cổng'}
        </Text>
        <Text style={styles.meta}>
          {formatClock(first(params.startedAt))} – {formatClock(first(params.endedAt))}
        </Text>

        <View style={styles.grid}>
          <Tile label="LƯỢT VÀO" value={number('entries')} tone="#FFFFFF" />
          <Tile label="LƯỢT RA" value={number('exits')} tone="#8CC2FF" />
          <Tile label="BỊ TỪ CHỐI" value={number('rejected')} tone="#FF9B84" />
          <Tile label="CHO VÀO THỦ CÔNG" value={number('overrides')} tone="#FFC773" />
          <Tile label="TRA CỨU CHO VÀO" value={number('lookups')} tone="#FFFFFF" />
          <Tile label="QUÉT OFFLINE" value={number('offline')} tone="#FFFFFF" />
        </View>

        {pending > 0 ? (
          <Text style={styles.warning}>
            Còn {pending} lượt quét offline CHƯA đồng bộ, chưa nằm trong số trên. Mở lại app khi có mạng để gửi lên.
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/scanner')}
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
          <Text style={styles.primaryText}>VỀ CA CỦA TÔI</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, { color: tone }]}>{value}</Text>
    </View>
  );
}

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090909' },
  content: { padding: 22, gap: 8 },
  brand: { color: '#FFFFFF', fontSize: 11, fontFamily: 'Inter_900Black', letterSpacing: 2 },
  title: { color: '#FFFFFF', fontSize: 34, fontFamily: 'Inter_900Black', marginTop: 10 },
  meta: { color: '#999999', fontSize: 14, fontFamily: 'Inter_400Regular' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 },
  tile: { width: '47%', minHeight: 86, justifyContent: 'center', padding: 14, borderRadius: 10, backgroundColor: '#141414', borderWidth: 1, borderColor: '#262626' },
  tileLabel: { color: '#95A298', fontSize: 9, fontFamily: 'Inter_900Black', letterSpacing: 1 },
  tileValue: { fontSize: 30, fontFamily: 'Inter_900Black', marginTop: 4 },
  warning: { color: '#FFC773', fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19, marginTop: 14 },
  primary: { minHeight: 54, marginTop: 22, borderRadius: 8, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#000000', fontSize: 13, fontFamily: 'Inter_900Black', letterSpacing: 0.8 },
  pressed: { opacity: 0.8 },
});
