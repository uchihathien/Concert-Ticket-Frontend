import { SymbolView } from 'expo-symbols';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/** Cùng giới hạn và bước phóng với khung xem sơ đồ của web (`ZoomableMapImage`). */
const MAX_ZOOM = 5;
const STEP = 1.4;
/** Kéo quá ngần này (điểm ảnh) mới tính là kéo — chạm nhẹ vẫn là bấm vào khu trên sơ đồ. */
const DRAG_SLOP = 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

type Touches = GestureResponderEvent['nativeEvent']['touches'];

function pinchOf(touches: Touches) {
  const [a, b] = [touches[0]!, touches[1]!];
  return {
    distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
    centre: { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 },
  };
}

/**
 * Khung xem sơ đồ phóng to được — bản mobile của `ZoomableMapImage` + `MapViewerToolbar` trên web.
 *
 * - Thanh công cụ cùng nút và cùng nhãn trợ năng với web: thu nhỏ, mức phóng (bấm để về vừa khung),
 *   phóng to, đặt lại, toàn màn hình.
 * - Chụm hai ngón để phóng; khi đã phóng thì kéo một ngón để di chuyển. Lúc chưa phóng thì không
 *   giữ cử chỉ một ngón, để cuộn trang vẫn như thường.
 * - Toàn màn hình mở một `Modal` riêng với cùng nội dung — Fullscreen API của trình duyệt không có
 *   trên app.
 *
 * Phóng bằng `transform` (Animated, chạy trên luồng giao diện) nên nội dung — ảnh hay SVG hàng nghìn
 * ghế — không phải vẽ lại khi phóng hoặc kéo.
 */
export function ZoomableMap({
  aspectRatio,
  maxHeight,
  renderContent,
  label = 'Sơ đồ',
  style,
  onGestureActive,
}: {
  /** Rộng / cao của nội dung. Khung lấy đúng tỉ lệ này, không kéo méo và không chừa lề thừa. */
  aspectRatio: number;
  /** Chiều cao tối đa của khung khi nằm trong trang. Nội dung dọc sẽ hẹp lại và căn giữa. */
  maxHeight: number;
  /** Vẽ nội dung lấp đầy khung. Là hàm vì chế độ toàn màn hình cần một bản thứ hai của nó. */
  renderContent: () => ReactNode;
  label?: string;
  style?: StyleProp<ViewStyle>;
  /** Báo cho màn hình chứa khi đang chụm/kéo sơ đồ, để tạm khoá cuộn trang. */
  onGestureActive?: (active: boolean) => void;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  return (
    <>
      <Viewer
        aspectRatio={aspectRatio}
        maxHeight={maxHeight}
        renderContent={renderContent}
        label={label}
        style={style}
        onGestureActive={onGestureActive}
        fullscreen={false}
        onToggleFullscreen={() => setFullscreen(true)}
      />
      <Modal
        visible={fullscreen}
        animationType="fade"
        onRequestClose={() => setFullscreen(false)}
        supportedOrientations={['portrait', 'landscape']}
        statusBarTranslucent>
        <StatusBar hidden />
        <SafeAreaView style={styles.modal}>
          {fullscreen ? (
            <FullscreenBody aspectRatio={aspectRatio} renderContent={renderContent} label={label} onClose={() => setFullscreen(false)} />
          ) : null}
        </SafeAreaView>
      </Modal>
    </>
  );
}

function FullscreenBody({
  aspectRatio,
  renderContent,
  label,
  onClose,
}: {
  aspectRatio: number;
  renderContent: () => ReactNode;
  label: string;
  onClose: () => void;
}) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setBox({ width, height });
  };
  return (
    <View style={styles.modalStage} onLayout={onLayout}>
      {box ? (
        <Viewer
          aspectRatio={aspectRatio}
          maxHeight={box.height}
          maxWidth={box.width}
          renderContent={renderContent}
          label={label}
          fullscreen
          onToggleFullscreen={onClose}
        />
      ) : null}
    </View>
  );
}

function Viewer({
  aspectRatio,
  maxHeight,
  maxWidth,
  renderContent,
  label,
  style,
  fullscreen,
  onToggleFullscreen,
  onGestureActive,
}: {
  aspectRatio: number;
  maxHeight: number;
  maxWidth?: number;
  renderContent: () => ReactNode;
  label: string;
  style?: StyleProp<ViewStyle>;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onGestureActive?: (active: boolean) => void;
}) {
  const window = useWindowDimensions();
  const [frameWidth, setFrameWidth] = useState(0);
  const available = maxWidth ?? frameWidth;
  // Vừa bề ngang hay vừa chiều cao, lấy cái nhỏ hơn: ảnh dọc thì hẹp lại thay vì để trống hai bên.
  const width = available > 0 ? Math.min(available, maxHeight * aspectRatio) : 0;
  const height = width / aspectRatio;

  // Giá trị Animated tạo một lần cho cả vòng đời khung (useState khởi tạo lười, không đọc ref lúc vẽ).
  const [scale] = useState(() => new Animated.Value(1));
  const [offset] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const current = useRef({ scale: 1, x: 0, y: 0 });
  const gesture = useRef<{
    touches: number;
    scale: number;
    x: number;
    y: number;
    distance: number;
    centre: { x: number; y: number };
  } | null>(null);
  const [percent, setPercent] = useState(100);
  const size = useRef({ width, height });
  useLayoutEffect(() => {
    size.current = { width, height };
  }, [width, height]);

  const apply = (next: { scale: number; x: number; y: number }, animated: boolean) => {
    // Kéo không quá mép: phần nội dung lòi ra ngoài khung chỉ là (scale − 1) × nửa khung mỗi bên.
    const maxX = ((next.scale - 1) * size.current.width) / 2;
    const maxY = ((next.scale - 1) * size.current.height) / 2;
    const value = { scale: next.scale, x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) };
    current.current = value;
    setPercent(Math.round(value.scale * 100));
    if (animated) {
      Animated.parallel([
        Animated.timing(scale, { toValue: value.scale, duration: 160, useNativeDriver: true }),
        Animated.timing(offset, { toValue: { x: value.x, y: value.y }, duration: 160, useNativeDriver: true }),
      ]).start();
    } else {
      scale.setValue(value.scale);
      offset.setValue({ x: value.x, y: value.y });
    }
  };

  const zoomBy = (factor: number) => {
    const { scale: s, x, y } = current.current;
    const next = clamp(s * factor, 1, MAX_ZOOM);
    // Phóng quanh tâm khung: điểm đang ở giữa vẫn ở giữa.
    apply({ scale: next, x: (x * next) / s, y: (y * next) / s }, true);
  };
  const reset = () => apply({ scale: 1, x: 0, y: 0 }, true);

  // Khung đổi cỡ (xoay máy, mở toàn màn hình) thì về vừa khung, khỏi kẹt ở một độ lệch không còn hợp lệ.
  useEffect(() => {
    apply({ scale: 1, x: 0, y: 0 }, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  const begin = (touches: Touches) => {
    const base = { touches: touches.length, ...current.current };
    gesture.current =
      touches.length >= 2 ? { ...base, ...pinchOf(touches) } : { ...base, distance: 0, centre: { x: touches[0]?.pageX ?? 0, y: touches[0]?.pageY ?? 0 } };
  };

  // PanResponder chỉ đọc các ref bên trong hàm xử lý cử chỉ (lúc chạm), không phải lúc vẽ — mẫu
  // chuẩn của React Native mà quy tắc của React Compiler không phân biệt được.
  /* eslint-disable react-hooks/refs */
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (event, state) =>
          event.nativeEvent.touches.length >= 2 ||
          (current.current.scale > 1 && (Math.abs(state.dx) > DRAG_SLOP || Math.abs(state.dy) > DRAG_SLOP)),
        onPanResponderGrant: (event) => {
          begin(event.nativeEvent.touches);
          onGestureActive?.(true);
        },
        onPanResponderMove: (event) => {
          const touches = event.nativeEvent.touches;
          // Đổi số ngón giữa chừng (nhấc một ngón khi đang chụm) thì lấy mốc mới, khỏi giật.
          if (!gesture.current || gesture.current.touches !== Math.min(touches.length, 2)) begin(touches);
          const start = gesture.current!;
          if (touches.length >= 2) {
            const { distance, centre } = pinchOf(touches);
            const next = clamp((start.scale * distance) / Math.max(1, start.distance), 1, MAX_ZOOM);
            const ratio = next / start.scale;
            apply(
              { scale: next, x: start.x * ratio + (centre.x - start.centre.x), y: start.y * ratio + (centre.y - start.centre.y) },
              false,
            );
          } else if (touches.length === 1 && start.scale > 1) {
            apply({ scale: start.scale, x: start.x + touches[0]!.pageX - start.centre.x, y: start.y + touches[0]!.pageY - start.centre.y }, false);
          }
        },
        onPanResponderRelease: () => {
          gesture.current = null;
          onGestureActive?.(false);
        },
        onPanResponderTerminate: () => {
          gesture.current = null;
          onGestureActive?.(false);
        },
        // Đang chụm/kéo sơ đồ thì không nhường cử chỉ cho danh sách cuộn bên ngoài.
        onPanResponderTerminationRequest: () => false,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onGestureActive],
  );
  /* eslint-enable react-hooks/refs */

  const canZoomIn = percent < MAX_ZOOM * 100;
  const canZoomOut = percent > 100;

  return (
    <View
      style={[styles.outer, fullscreen && styles.outerFullscreen, style]}
      onLayout={maxWidth === undefined ? (event) => setFrameWidth(event.nativeEvent.layout.width) : undefined}>
      {width > 0 ? (
        <View
          style={[styles.frame, fullscreen && styles.frameFullscreen, { width, height, maxHeight: fullscreen ? window.height : maxHeight }]}
          {...responder.panHandlers}>
          <Animated.View
            accessibilityRole="image"
            accessibilityLabel={label}
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ translateX: offset.x }, { translateY: offset.y }, { scale }] },
            ]}>
            {renderContent()}
          </Animated.View>
          <View style={styles.toolbar} accessibilityRole="toolbar" accessibilityLabel="Điều khiển sơ đồ">
            <ToolButton
              icon={{ ios: 'minus.magnifyingglass', android: 'zoom_out', web: 'zoom_out' }}
              label="Thu nhỏ sơ đồ"
              disabled={!canZoomOut}
              onPress={() => zoomBy(1 / STEP)}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Mức phóng ${percent}%. Bấm để đặt lại vừa khung`}
              onPress={reset}
              style={styles.percent}>
              <Text style={styles.percentText}>{percent}%</Text>
            </Pressable>
            <ToolButton
              icon={{ ios: 'plus.magnifyingglass', android: 'zoom_in', web: 'zoom_in' }}
              label="Phóng to sơ đồ"
              disabled={!canZoomIn}
              onPress={() => zoomBy(STEP)}
            />
            <ToolButton
              icon={{ ios: 'arrow.counterclockwise', android: 'refresh', web: 'refresh' }}
              label="Đặt lại góc nhìn sơ đồ"
              onPress={reset}
            />
            <ToolButton
              icon={
                fullscreen
                  ? { ios: 'arrow.down.right.and.arrow.up.left', android: 'fullscreen_exit', web: 'fullscreen_exit' }
                  : { ios: 'arrow.up.left.and.arrow.down.right', android: 'fullscreen', web: 'fullscreen' }
              }
              label={fullscreen ? 'Thoát toàn màn hình' : 'Xem sơ đồ toàn màn hình'}
              onPress={onToggleFullscreen}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function ToolButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: { ios: string; android: string; web: string };
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.tool, pressed && styles.toolPressed, disabled && styles.toolDisabled]}>
      <SymbolView name={icon as never} tintColor="#FFFFFF" size={17} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: { width: '100%', alignItems: 'center' },
  outerFullscreen: { flex: 1, justifyContent: 'center' },
  frame: { overflow: 'hidden', borderRadius: 13, borderWidth: 1, borderColor: '#262626', backgroundColor: '#141414' },
  frameFullscreen: { borderRadius: 0, borderWidth: 0, backgroundColor: '#000000' },
  toolbar: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(12,12,12,0.86)',
  },
  tool: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  toolPressed: { backgroundColor: 'rgba(255,255,255,0.14)' },
  toolDisabled: { opacity: 0.35 },
  percent: { minWidth: 46, height: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  percentText: { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter_700Bold', fontVariant: ['tabular-nums'] },
  modal: { flex: 1, backgroundColor: '#000000' },
  modalStage: { flex: 1 },
});
