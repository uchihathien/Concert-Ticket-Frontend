import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import 'react-native-reanimated';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
  useFonts,
} from '@expo-google-fonts/inter';
import { isStaffApp } from '@/lib/app-variant';
import { MobileAuthProvider, useMobileAuth } from '@/lib/auth-context';

/** Cả hai bản app theo tông Framer đen/trắng của web. */
const SCREEN_BG = '#090909';
const ACCENT = '#FFFFFF';

export default function RootLayout() {
  // Inter như web (`next/font`). Mỗi độ đậm là một họ riêng (`Inter_700Bold`…) vì Android không tự
  // chọn mặt chữ theo `fontWeight` với font nạp lúc chạy. Lỗi nạp font thì vẫn mở app bằng font hệ thống.
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
  });
  if (!fontsLoaded && !fontError) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={ACCENT} size="large" />
      </View>
    );
  }
  return (
    <MobileAuthProvider>
      <StatusBar style="light" />
      <RootNavigator />
    </MobileAuthProvider>
  );
}

/**
 * Mỗi vai một nhóm route, và chỉ nhóm của vai đang mở là tồn tại với router: nhóm khác không điều
 * hướng tới được, kể cả bằng deep link.
 *
 * Bản NexaTicket chỉ có nhóm (customer) — khách chưa đăng nhập cũng ở đó. Bản NexaTicket Staff chỉ
 * có (organizer) và (scanner), cộng màn đăng nhập nhân viên (OIDC, tài khoản của chính họ) khi chưa
 * đăng nhập.
 */
function RootNavigator() {
  const { ready, mode, refresh, signOut } = useMobileAuth();

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={ACCENT} size="large" />
      </View>
    );
  }

  if (mode === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.brand}>NEXATICKET</Text>
        <Text style={styles.title}>Chưa xác định được quyền</Text>
        <Text style={styles.copy}>Không hỏi được quyền của tài khoản từ máy chủ. Kiểm tra kết nối rồi thử lại.</Text>
        <Pressable accessibilityRole="button" onPress={() => void refresh()} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
          <Text style={styles.primaryText}>Thử lại</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => void signOut()} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
          <Text style={styles.secondaryText}>Đăng xuất</Text>
        </Pressable>
      </View>
    );
  }

  if (mode === 'not-customer' || mode === 'not-staff') {
    return (
      <View style={styles.center}>
        <Text style={styles.brand}>{isStaffApp ? 'NEXATICKET STAFF' : 'NEXATICKET'}</Text>
        <Text style={styles.title}>{mode === 'not-staff' ? 'Tài khoản không có quyền nhân viên' : 'Không dùng được ở ứng dụng này'}</Text>
        <Text style={styles.copy}>
          {mode === 'not-staff'
            ? 'Tài khoản này chưa được thêm vào tổ chức nào với vai Staff. Gửi email hoặc số điện thoại bạn đã đăng ký cho ban tổ chức để được thêm.'
            : 'Tài khoản quản trị nền tảng không dùng để mua vé. Hãy đăng nhập bằng tài khoản cá nhân, hoặc dùng trang quản trị web.'}
        </Text>
        <Pressable accessibilityRole="button" onPress={() => void signOut()} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
          <Text style={styles.secondaryText}>Đăng xuất</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: SCREEN_BG } }}>
      <Stack.Protected guard={!isStaffApp && mode === 'customer'}>
        <Stack.Screen name="(customer)" />
      </Stack.Protected>
      <Stack.Protected guard={isStaffApp && mode === 'staff-login'}>
        <Stack.Screen name="staff-login" />
      </Stack.Protected>
      <Stack.Protected guard={isStaffApp && mode === 'organizer'}>
        <Stack.Screen name="(organizer)" />
      </Stack.Protected>
      <Stack.Protected guard={isStaffApp && mode === 'scanner'}>
        <Stack.Screen name="(scanner)" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: SCREEN_BG, paddingHorizontal: 26 },
  brand: { color: ACCENT, fontSize: 11, fontFamily: 'Inter_900Black', letterSpacing: 2 },
  title: { color: '#FFFFFF', fontSize: 24, fontFamily: 'Inter_800ExtraBold', marginTop: 14, textAlign: 'center' },
  copy: { color: '#999999', fontSize: 14, fontFamily: 'Inter_400Regular', lineHeight: 21, marginTop: 10, marginBottom: 24, textAlign: 'center' },
  primary: { minHeight: 50, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFFFF' },
  primaryText: { color: '#000000', fontSize: 14, fontFamily: 'Inter_800ExtraBold' },
  secondary: { minHeight: 46, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginTop: 10, borderRadius: 10, borderWidth: 1, borderColor: '#333333' },
  secondaryText: { color: '#FF8A80', fontSize: 14, fontFamily: 'Inter_700Bold' },
  pressed: { opacity: 0.8 },
});
