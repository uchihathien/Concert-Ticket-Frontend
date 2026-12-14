import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/** Header của các màn mở từ tab Tài khoản: nút quay lại + tiêu đề, cùng tông với app. */
export function ScreenHeader({ title }: { title: string }) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Quay lại"
        hitSlop={8}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor="#FFFFFF" size={20} />
      </Pressable>
      <Text numberOfLines={1} style={styles.title}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#1C1C1C' },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#141414' },
  pressed: { opacity: 0.75 },
  title: { flex: 1, color: '#FFFFFF', fontSize: 18, fontFamily: 'Inter_800ExtraBold' },
});
