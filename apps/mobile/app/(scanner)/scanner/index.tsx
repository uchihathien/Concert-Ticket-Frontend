import { ApiError } from '@nexaticket/ts-sdk';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SessionPicker } from '@/components/SessionPicker';
import { SwitchRoleButton } from '@/components/SwitchRoleButton';
import { useMobileAuth } from '@/lib/auth-context';
import { purgeExpired } from '@/lib/offline/store';
import { formatClock, formatSessionDate } from '@/lib/scan-verdicts';
import {
  beginShift,
  loadMyShifts,
  scanParams,
  shiftScanParams,
  type MyShiftItem,
  type ScannerAssignment,
  type ScannerContext,
  type ScannerSession,
} from '@/lib/scanner-sessions';

/**
 * "Sự kiện được gán" — màn đầu tiên của Staff sau khi đăng nhập.
 *
 * Staff đăng nhập bằng chính tài khoản NexaTicket của mình; ban tổ chức thêm họ vào tổ chức với vai
 * Staff rồi gán sự kiện (hoặc từng suất) gần ngày diễn. Màn này liệt kê đúng những phân công còn
 * hiệu lực — sắp tới và đang diễn ra — và chỉ mở máy quét cho các suất trong đó. Phân công tự hết
 * hạn 6 giờ sau khi suất cuối kết thúc nên không còn hiện ở đây.
 *
 * Người quản lý sự kiện không bị giới hạn theo phân công: họ thấy khối "Soát mọi suất" để mở bất kỳ
 * suất nào của tổ chức.
 */
export default function AssignedEventsScreen() {
  const { signOut } = useMobileAuth();
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  const [context, setContext] = useState<ScannerContext | null>(null);
  const [shifts, setShifts] = useState<MyShiftItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [shiftError, setShiftError] = useState<string | null>(null);

  const load = useCallback(() => {
    // Dữ liệu vé của suất đã kết thúc quá 6 giờ không còn lý do ở lại trên máy.
    purgeExpired();
    return loadMyShifts()
      .then((value) => {
        setContext(value.scanner);
        setShifts(value.shifts);
        setError(null);
      })
      .catch((cause: unknown) => {
        setError(
          cause instanceof ApiError && cause.status === 401
            ? 'Phiên đăng nhập đã hết hạn. Đăng nhập lại.'
            : 'Không tải được sự kiện được gán. Kiểm tra kết nối rồi kéo xuống để thử lại.',
        );
      });
  }, []);

  // Tải lại mỗi lần quay về màn này: ban tổ chức có thể vừa gán thêm hoặc gỡ bớt.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const manager = context !== null && !context.assignedOnly && context.organizations.length > 0;
  // Ca đã kết thúc không còn việc gì để làm trên màn này.
  const openShifts = shifts.filter((shift) => shift.state !== 'ENDED');

  async function start(shift: MyShiftItem) {
    setStartingId(shift.id);
    setShiftError(null);
    try {
      await beginShift(shift);
      router.push({ pathname: '/scanner/scan', params: shiftScanParams(shift) });
      void load();
    } catch (cause) {
      setShiftError(
        cause instanceof ApiError
          ? cause.message
          : 'Không bắt đầu được ca. Kiểm tra kết nối rồi thử lại.',
      );
    } finally {
      setStartingId(null);
    }
  }
  const assignments = context?.assignments ?? [];
  const showPicker = Boolean(pick) || manager || (context !== null && context.organizations.length === 0);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.topline}>
        <View>
          <Text style={styles.brand}>NEXATICKET STAFF</Text>
          <View style={styles.status}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>SỰ KIỆN ĐƯỢC GÁN</Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <SwitchRoleButton />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đăng xuất nhân viên"
            onPress={() => void signOut()}
            style={({ pressed }) => [styles.signOut, pressed && styles.signOutPressed]}>
            <Text style={styles.signOutText}>Đăng xuất</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor="#FFFFFF"
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
          />
        }>
        <Text style={styles.title}>Sự kiện được gán</Text>
        <Text style={styles.subtitle}>Sự kiện sắp tới và đang diễn ra mà ban tổ chức giao cho bạn soát vé.</Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/*
          Không có ca nào mà tài khoản chỉ có vai soát vé: bấm vào suất bên dưới sẽ bị backend từ
          chối (SHIFT_NOT_ACTIVE). Nói trước ở đây, kèm đúng chỗ ban tổ chức phải thao tác.
        */}
        {context !== null && context.assignedOnly && openShifts.length === 0 && assignments.length > 0 ? (
          <View style={styles.shiftBlock}>
            <Text style={styles.kicker}>CHƯA CÓ CA TRỰC</Text>
            <Text style={styles.pickerCopy}>
              Bạn được gán sự kiện nhưng ban tổ chức chưa tạo ca trực nào cho bạn, nên máy quét sẽ từ
              chối. Nhờ ban tổ chức vào Phân công soát vé để tạo ca cho suất này.
            </Text>
          </View>
        ) : null}

        {openShifts.length > 0 ? (
          <View style={styles.shiftBlock}>
            <Text style={styles.kicker}>CA TRỰC CỦA TÔI</Text>
            <Text style={styles.pickerCopy}>
              Nhân viên soát vé phải bắt đầu ca mới quét được vé. Mở được sớm nhất 30 phút trước giờ ca.
            </Text>
            {openShifts.map((shift) => (
              <ShiftCard
                key={shift.id}
                shift={shift}
                starting={startingId === shift.id}
                disabled={startingId !== null}
                onStart={() => void start(shift)}
                onOpen={() => router.push({ pathname: '/scanner/scan', params: shiftScanParams(shift) })}
              />
            ))}
            {shiftError ? <Text style={styles.error}>{shiftError}</Text> : null}
          </View>
        ) : null}

        {context === null && !error ? (
          <View style={styles.loading}><ActivityIndicator color="#FFFFFF" size="large" /></View>
        ) : null}

        {context !== null && context.assignedOnly && assignments.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Bạn chưa được gán sự kiện nào.</Text>
            <Text style={styles.emptyCopy}>Liên hệ ban tổ chức.</Text>
          </View>
        ) : null}

        {context !== null
          ? assignments.map((assignment) => (
              <AssignmentCard
                key={`${assignment.organizationId}:${assignment.eventId}:${assignment.eventSessionId ?? 'all'}`}
                assignment={assignment}
                sessions={context.sessions}
              />
            ))
          : null}

        {showPicker ? (
          <View style={styles.picker}>
            <Text style={styles.kicker}>{context?.organizations.length ? 'SOÁT MỌI SUẤT' : 'CHƯA THUỘC TỔ CHỨC NÀO'}</Text>
            <Text style={styles.pickerCopy}>
              {context?.organizations.length
                ? 'Bạn quản lý sự kiện nên soát được mọi suất của tổ chức mà không cần được gán.'
                : 'Tài khoản chưa được thêm vào tổ chức nào. Nhờ ban tổ chức thêm bạn với vai Staff.'}
            </Text>
            <SessionPicker />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Một ca trực: cổng, khung giờ, và nút mở phiên ca.
 *
 * Ba trạng thái, ba nút khác nhau — nhân viên ở cửa không phải đoán vì sao máy quét từ chối:
 * đang trong ca thì vào thẳng máy quét, tới giờ thì bắt đầu ca, chưa tới giờ thì nói rõ còn chờ.
 */
function ShiftCard({
  shift,
  starting,
  disabled,
  onStart,
  onOpen,
}: {
  shift: MyShiftItem;
  starting: boolean;
  disabled: boolean;
  onStart: () => void;
  onOpen: () => void;
}) {
  const inShift = shift.myStartedAt !== null;
  return (
    <View style={[styles.card, inShift && styles.cardActive]}>
      <Text style={styles.cardOrg}>{shift.organizationName.toUpperCase()}</Text>
      <Text style={styles.cardTitle}>{shift.eventTitle ?? 'Sự kiện'}</Text>
      <Text style={styles.cardMeta}>
        Cổng {shift.gateName} · {formatClock(shift.startsAt)}–{formatClock(shift.endsAt)}{' '}
        {formatSessionDate(shift.startsAt)}
      </Text>
      <Text style={[styles.cardStatus, inShift && styles.cardStatusActive]}>
        {inShift ? 'ĐANG TRONG CA' : shift.canStart ? 'ĐẾN GIỜ BẮT ĐẦU CA' : 'CHƯA TỚI GIỜ'}
      </Text>

      {inShift ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpen}
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
          <Text style={styles.primaryText}>Mở máy quét</Text>
          <Text style={styles.arrow}>›</Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: disabled || !shift.canStart }}
          disabled={disabled || !shift.canStart}
          onPress={onStart}
          style={({ pressed }) => [
            styles.primary,
            pressed && styles.pressed,
            !shift.canStart && styles.primaryOff,
          ]}>
          <Text style={styles.primaryText}>{starting ? 'Đang bắt đầu ca...' : 'Bắt đầu ca'}</Text>
          <Text style={styles.arrow}>›</Text>
        </Pressable>
      )}

      {!inShift && !shift.canStart ? (
        <Text style={styles.cardMeta}>Quay lại lúc {formatClock(shift.startsAt)} — mở được sớm 30 phút.</Text>
      ) : null}
    </View>
  );
}

const STATUS_TEXT: Record<string, string> = {
  ONGOING: 'ĐANG DIỄN RA',
  UPCOMING: 'SẮP TỚI',
  UNKNOWN: 'CHƯA RÕ LỊCH',
};

/**
 * Một phân công: sự kiện, trạng thái, và nút mở máy quét cho từng suất trong phạm vi được gán.
 *
 * Chỉ suất còn trong danh sách soát của backend (`sessions`, đã bỏ suất đã kết thúc) mới có nút —
 * suất trong phạm vi nhưng đã xong thì chỉ hiện giờ, không mời bấm vào một suất sẽ bị từ chối.
 */
function AssignmentCard({ assignment, sessions }: { assignment: ScannerAssignment; sessions: ScannerSession[] }) {
  const ongoing = assignment.status === 'ONGOING';
  const open = new Map(
    sessions
      .filter((session) => session.organizationId === assignment.organizationId)
      .map((session) => [session.eventSessionId, session]),
  );
  return (
    <View style={[styles.card, ongoing && styles.cardActive]}>
      <Text style={styles.cardOrg}>{assignment.organizationName.toUpperCase()}</Text>
      <Text style={styles.cardTitle}>{assignment.eventTitle ?? 'Sự kiện'}</Text>
      {assignment.venueName ? <Text style={styles.cardMeta}>{assignment.venueName}</Text> : null}
      <Text style={[styles.cardStatus, ongoing && styles.cardStatusActive]}>
        {STATUS_TEXT[assignment.status] ?? assignment.status}
        {assignment.eventSessionId ? '' : ' · CẢ SỰ KIỆN'}
      </Text>
      {assignment.sessions.map((item) => {
        const session = open.get(item.eventSessionId);
        return session ? (
          <Pressable
            key={item.eventSessionId}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/scanner/scan', params: scanParams(session) })}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
            <Text style={styles.primaryText}>Suất {formatSessionDate(item.startsAt)}</Text>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
        ) : (
          <Text key={item.eventSessionId} style={styles.cardMeta}>
            Suất {formatSessionDate(item.startsAt)} · đã kết thúc {item.endsAt ? formatClock(item.endsAt) : ''}
          </Text>
        );
      })}
      {assignment.expiresAt ? (
        <Text style={styles.cardMeta}>Phân công hết hiệu lực lúc {formatClock(assignment.expiresAt)} {formatSessionDate(assignment.expiresAt)}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090909' },
  scrollView: { flex: 1 },
  topline: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, borderBottomWidth: 1, borderBottomColor: '#26312A' },
  brand: { color: '#E6EEE8', fontSize: 12, fontFamily: 'Inter_900Black', letterSpacing: 1.4 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF' },
  statusText: { color: '#A8B4AA', fontSize: 10, fontFamily: 'Inter_800ExtraBold' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  signOut: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 7, borderWidth: 1, borderColor: '#333333' },
  signOutPressed: { borderColor: '#B8624C', backgroundColor: '#2A201D' },
  signOutText: { color: '#999999', fontSize: 13, fontFamily: 'Inter_700Bold' },
  content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 32, gap: 14 },
  title: { color: '#FFFFFF', fontSize: 34, lineHeight: 40, fontFamily: 'Inter_900Black' },
  subtitle: { color: '#999999', fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 21 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  shiftBlock: { gap: 10 },
  primaryOff: { opacity: 0.45 },
  error: { color: '#FF8A80', fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
  empty: { padding: 18, borderRadius: 10, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  emptyTitle: { color: '#FFFFFF', fontSize: 16, fontFamily: 'Inter_800ExtraBold' },
  emptyCopy: { color: '#999999', fontSize: 13, fontFamily: 'Inter_400Regular', marginTop: 6 },
  card: { padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414', gap: 6 },
  cardActive: { borderColor: '#77B44A', backgroundColor: '#1D2B1E' },
  cardOrg: { color: '#95A298', fontSize: 9, fontFamily: 'Inter_900Black', letterSpacing: 1.4 },
  cardTitle: { color: '#FFFFFF', fontSize: 18, fontFamily: 'Inter_900Black' },
  cardMeta: { color: '#999999', fontSize: 13, fontFamily: 'Inter_400Regular' },
  cardStatus: { color: '#999999', fontSize: 10, fontFamily: 'Inter_900Black', letterSpacing: 1.2, marginTop: 2 },
  cardStatusActive: { color: '#FFFFFF' },
  primary: { minHeight: 52, marginTop: 6, paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  primaryText: { color: '#000000', fontSize: 15, fontFamily: 'Inter_700Bold' },
  arrow: { color: '#000000', fontSize: 22, fontFamily: 'Inter_700Bold' },
  pressed: { opacity: 0.8 },
  picker: { marginTop: 12, gap: 8 },
  kicker: { color: '#FFFFFF', fontSize: 10, fontFamily: 'Inter_900Black', letterSpacing: 2 },
  pickerCopy: { color: '#999999', fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 19 },
});
