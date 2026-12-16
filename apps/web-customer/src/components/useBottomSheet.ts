'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';

/** Kéo quá quãng này (px) rồi thả là đóng. */
export const DISMISS_DISTANCE = 100;
/** Hoặc vuốt nhanh hơn tốc độ này (px/ms) — vuốt mạnh một nhát ngắn cũng phải đóng được. */
export const DISMISS_VELOCITY = 0.5;

const SNAP_BACK_MS = 220;
const CLOSE_MS = 200;
const EASE_OUT = 'cubic-bezier(0.32, 0.72, 0, 1)';

/** Chỗ bắt đầu kéo được bất kể nội dung đang cuộn tới đâu: thanh kéo + đầu sheet. */
export const SHEET_HANDLE_ATTR = 'data-sheet-handle';

function prefersReducedMotion() {
  // Không có matchMedia (jsdom, trình duyệt rất cũ) thì coi như không muốn chuyển động.
  return (
    typeof window.matchMedia !== 'function' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function setSheetStyle(sheet: HTMLElement, transform: string, transition: string) {
  sheet.style.transition = transition;
  sheet.style.transform = transform;
}

/**
 * Khoá cuộn trang nền khi sheet mở, trả nguyên trạng khi đóng.
 *
 * `<dialog>` modal làm nền trơ với chuột/bàn phím nhưng KHÔNG chặn cuộn: trên iOS, vuốt trên lớp
 * phủ vẫn cuộn trang phía sau, và cuộn hết danh sách trong sheet thì cuộn lây ra trang. Chỉ
 * `overflow: hidden` trên body là không đủ với Safari iOS, nên ghim body bằng `position: fixed`
 * rồi trả lại đúng vị trí cuộn cũ.
 */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const { body, documentElement: html } = document;
    const scrollY = window.scrollY;
    const scrollbar = window.innerWidth - html.clientWidth;
    const previous = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      overflow: body.style.overflow,
      paddingRight: body.style.paddingRight,
    };

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.overflow = 'hidden';
    // Thanh cuộn biến mất thì trang nhảy sang phải một khoảng; bù lại bằng padding.
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;

    return () => {
      Object.assign(body.style, previous);
      // Trả vị trí cuộn tức thì, kể cả khi trang bật scroll-behavior: smooth.
      const behavior = html.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      window.scrollTo(0, scrollY);
      html.style.scrollBehavior = behavior;
    };
  }, [locked]);
}

/**
 * Hướng đóng của tấm trượt:
 * - `down`: bottom sheet neo đáy, kéo xuống để đóng (sheet bộ lọc).
 * - `left`: drawer neo trái, vuốt sang trái để đóng (menu hamburger).
 */
export type SheetDirection = 'down' | 'left';

/** Ngón tay phải đi quá quãng này (px) mới chốt đây là kéo ngang hay cuộn dọc. */
const AXIS_LOCK_DISTANCE = 6;

interface SheetDragOptions {
  open: boolean;
  sheetRef: RefObject<HTMLElement | null>;
  /** Vùng cuộn bên trong sheet. Hướng `down`: chỉ kéo đóng từ đây khi nó đang ở đỉnh. */
  scrollRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  direction?: SheetDirection;
}

/** Vị trí đã đóng hẳn, và vị trí khi kéo được `offset` px theo hướng đóng. */
function closedTransform(direction: SheetDirection) {
  return direction === 'left' ? 'translate3d(-100%, 0, 0)' : 'translate3d(0, 100%, 0)';
}

function draggedTransform(direction: SheetDirection, offset: number) {
  return direction === 'left'
    ? `translate3d(${-offset}px, 0, 0)`
    : `translate3d(0, ${offset}px, 0)`;
}

/**
 * Kéo để đóng cho một tấm trượt (bottom sheet hoặc drawer trái), và hàm `dismiss()` đóng có hoạt
 * ảnh cho nút X / nền / phím Esc dùng chung.
 *
 * Hướng `down` — phân xử giữa "cuộn danh sách" và "kéo sheet" được chốt MỘT LẦN lúc chạm xuống:
 * - chạm vào thanh kéo / đầu sheet → luôn là kéo sheet (vùng này có `touch-action: none`);
 * - chạm vào vùng nội dung → chỉ thành kéo sheet nếu lúc đó vùng cuộn đang ở đỉnh
 *   (`scrollTop <= 0`) VÀ nhát vuốt đầu tiên hướng xuống. Vuốt lên, hoặc đang cuộn dở giữa
 *   danh sách, thì nhường hẳn cho trình duyệt cuộn.
 *
 * Hướng `left` — cuộn (dọc) và kéo đóng (ngang) khác trục, nên không cần biết vùng cuộn đang ở
 * đâu: chờ ngón tay đi được vài px rồi chốt trục. Ngang và sang trái → kéo drawer; dọc, hoặc
 * sang phải → nhường cho trình duyệt.
 *
 * Dùng touch event gắn tay với `passive: false` chứ không dùng onTouchMove của React (React gắn
 * listener touchmove ở dạng passive nên `preventDefault()` bị bỏ qua — trình duyệt vừa cuộn vừa
 * kéo cùng lúc). Cũng không dùng pointer event: trình duyệt nhận cử chỉ cuộn là bắn
 * `pointercancel` và cướp luôn cử chỉ, đúng chỗ ta cần giữ lại.
 */
export function useSheetDrag({
  open,
  sheetRef,
  scrollRef,
  onClose,
  direction = 'down',
}: SheetDragOptions) {
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dismiss = useCallback(() => {
    const sheet = sheetRef.current;
    if (!sheet || prefersReducedMotion()) {
      onCloseRef.current();
      return;
    }
    if (closeTimer.current) return; // đang đóng dở rồi
    setSheetStyle(sheet, closedTransform(direction), `transform ${CLOSE_MS}ms ease-in`);
    // setTimeout thay vì transitionend: transitionend không bắn nếu transform không đổi (ví dụ
    // sheet đã bị kéo sát đáy) và lúc đó sheet sẽ kẹt mở.
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      onCloseRef.current();
    }, CLOSE_MS);
  }, [sheetRef, direction]);

  // Đóng xong thì xoá dấu vết kéo, để lần mở sau sheet hiện từ vị trí gốc.
  useEffect(() => {
    if (open) return;
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    const sheet = sheetRef.current;
    if (sheet) setSheetStyle(sheet, '', '');
  }, [open, sheetRef]);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!open || !sheet) return;

    const horizontal = direction === 'left';

    let tracking = false;
    let dragging = false;
    let canDrag = false;
    let startX = 0;
    let startY = 0;
    let offset = 0;
    let lastPos = 0;
    let lastTime = 0;
    let velocity = 0;

    const reset = () => {
      tracking = false;
      dragging = false;
      offset = 0;
      velocity = 0;
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || closeTimer.current) return;
      const touch = event.touches[0]!;

      tracking = true;
      startX = touch.clientX;
      startY = touch.clientY;
      lastPos = horizontal ? startX : startY;
      lastTime = event.timeStamp;
      offset = 0;
      velocity = 0;

      if (horizontal) {
        // Trục được chốt ở touchmove đầu tiên đủ xa.
        dragging = false;
        canDrag = true;
        return;
      }

      const target = event.target as Element | null;
      const fromHandle = Boolean(target?.closest(`[${SHEET_HANDLE_ATTR}]`));
      const scroller = scrollRef.current;
      const atTop = !scroller || scroller.scrollTop <= 0;
      dragging = fromHandle;
      canDrag = fromHandle || atTop;
      if (dragging) sheet.style.transition = 'none';
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking) return;
      const touch = event.touches[0]!;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      // Quãng đi theo hướng ĐÓNG: sang trái với drawer, xuống dưới với bottom sheet.
      const delta = horizontal ? -dx : dy;

      if (!dragging) {
        if (horizontal) {
          if (Math.abs(dx) < AXIS_LOCK_DISTANCE && Math.abs(dy) < AXIS_LOCK_DISTANCE) return;
          // Đi dọc nhiều hơn ngang là cuộn danh sách; vuốt sang phải thì không có gì để kéo.
          if (Math.abs(dy) >= Math.abs(dx) || dx > 0) {
            tracking = false;
            return;
          }
        } else {
          // Nhát đầu hướng lên, hoặc danh sách không ở đỉnh: đây là cuộn, buông cử chỉ này.
          if (!canDrag || delta < 0) {
            tracking = false;
            return;
          }
          if (delta === 0) return;
        }
        dragging = true;
        sheet.style.transition = 'none';
      }

      if (event.cancelable) event.preventDefault();

      const pos = horizontal ? touch.clientX : touch.clientY;
      const dt = event.timeStamp - lastTime;
      // Tốc độ dương = đang đi theo hướng đóng.
      if (dt > 0) velocity = (horizontal ? lastPos - pos : pos - lastPos) / dt;
      lastPos = pos;
      lastTime = event.timeStamp;

      // Không cho kéo vượt quá vị trí gốc.
      offset = Math.max(0, delta);
      sheet.style.transform = draggedTransform(direction, offset);
    };

    const onTouchEnd = () => {
      if (!tracking) return;
      const wasDragging = dragging;
      const shouldClose = offset > DISMISS_DISTANCE || (offset > 0 && velocity > DISMISS_VELOCITY);
      reset();
      if (!wasDragging) return;

      if (shouldClose) {
        dismiss();
      } else {
        // Chưa đủ ngưỡng: trôi về chỗ cũ.
        setSheetStyle(sheet, '', `transform ${SNAP_BACK_MS}ms ${EASE_OUT}`);
      }
    };

    const onTouchCancel = () => {
      if (dragging) setSheetStyle(sheet, '', `transform ${SNAP_BACK_MS}ms ${EASE_OUT}`);
      reset();
    };

    sheet.addEventListener('touchstart', onTouchStart, { passive: true });
    sheet.addEventListener('touchmove', onTouchMove, { passive: false });
    sheet.addEventListener('touchend', onTouchEnd);
    sheet.addEventListener('touchcancel', onTouchCancel);
    return () => {
      sheet.removeEventListener('touchstart', onTouchStart);
      sheet.removeEventListener('touchmove', onTouchMove);
      sheet.removeEventListener('touchend', onTouchEnd);
      sheet.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [open, sheetRef, scrollRef, dismiss, direction]);

  return { dismiss };
}
