import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ZoomableMap } from './ZoomableMap';

/** Tỉ lệ tạm khi chưa đọc được kích thước ảnh — cùng giá trị mặc định với web (`--map-ratio`). */
const FALLBACK_RATIO = 1.4;

/**
 * Ảnh sơ đồ do ban tổ chức tải lên, xem được phóng to — bản mobile của `ZoomableMapImage` (web).
 *
 * Khung lấy đúng tỉ lệ của ảnh (đọc kích thước thật bằng `Image.getSize`), nên ảnh không bị kéo méo,
 * không bị cắt, và không còn khoảng trống thừa như khung cao cố định 220 điểm của bản cũ.
 */
export function ZoomableMapImage({
  uri,
  label = 'Sơ đồ khu vực ghế',
  onGestureActive,
}: {
  uri: string;
  label?: string;
  onGestureActive?: (active: boolean) => void;
}) {
  const window = useWindowDimensions();
  // Tỉ lệ gắn với đúng URL đã đo: đổi ảnh thì tự về trạng thái đang tải, khỏi setState trong effect.
  const [measured, setMeasured] = useState<{ uri: string; ratio: number } | null>(null);
  const ratio = measured?.uri === uri ? measured.ratio : null;

  useEffect(() => {
    let active = true;
    Image.getSize(
      uri,
      (width, height) => {
        if (active) setMeasured({ uri, ratio: width > 0 && height > 0 ? width / height : FALLBACK_RATIO });
      },
      () => {
        if (active) setMeasured({ uri, ratio: FALLBACK_RATIO });
      },
    );
    return () => {
      active = false;
    };
  }, [uri]);

  if (ratio === null) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#FFFFFF" />
      </View>
    );
  }

  return (
    <ZoomableMap
      aspectRatio={ratio}
      // Cùng trần với web: min(70vh, 620px).
      maxHeight={Math.min(window.height * 0.7, 620)}
      label={label}
      onGestureActive={onGestureActive}
      renderContent={() => <Image source={{ uri }} resizeMode="contain" style={styles.image} accessibilityIgnoresInvertColors />}
    />
  );
}

const styles = StyleSheet.create({
  loading: { height: 220, alignItems: 'center', justifyContent: 'center', borderRadius: 13, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  image: { width: '100%', height: '100%' },
});
