/**
 * Thông báo "tồn kho ghế vừa đổi" từ realtime-gateway (`/ws/sessions/{eventSessionId}`).
 *
 * Message chỉ mang số version, không mang ghế: `{"type":"availability","eventSessionId","version"}`.
 * Nhận được thì người dùng tải lại sơ đồ — rẻ, vì `fetchSeatMap` gửi ETag và phần lớn lần tải lại
 * kết thúc bằng 304. Dùng chung cho web (WebSocket của trình duyệt) và app (WebSocket của React
 * Native): cả hai đều có `globalThis.WebSocket` cùng giao diện.
 *
 * Mất kết nối thì tự nối lại với độ trễ tăng dần (1s → 30s). Trong lúc mất kết nối, nơi gọi nên
 * tự poll — `onStatus(false)` là tín hiệu để bật poll dày lại.
 */

export interface SeatAvailabilityMessage {
  type: 'availability';
  eventSessionId: string;
  version: number;
}

export interface SeatAvailabilityOptions {
  /** Gốc WebSocket, ví dụ `ws://localhost:8100`. */
  baseUrl: string;
  eventSessionId: string;
  onChange: (message: SeatAvailabilityMessage) => void;
  /** `true` khi đã kết nối, `false` khi mất kết nối — để nơi gọi đổi nhịp poll dự phòng. */
  onStatus?: (connected: boolean) => void;
}

const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 30_000;

/** Trả về hàm huỷ đăng ký. Không có `WebSocket` (SSR, test) thì không làm gì. */
export function subscribeSeatAvailability(options: SeatAvailabilityOptions): () => void {
  const WebSocketImpl = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WebSocketImpl || !options.baseUrl) return () => {};

  const url = `${options.baseUrl.replace(/\/$/, '')}/ws/sessions/${encodeURIComponent(options.eventSessionId)}`;
  let socket: WebSocket | null = null;
  let retryMs = MIN_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const connect = () => {
    if (stopped) return;
    try {
      socket = new WebSocketImpl(url);
    } catch {
      schedule();
      return;
    }
    socket.onopen = () => {
      retryMs = MIN_RETRY_MS;
      options.onStatus?.(true);
    };
    socket.onmessage = (event: MessageEvent) => {
      const message = parse(event.data);
      if (message && message.eventSessionId === options.eventSessionId) options.onChange(message);
    };
    socket.onclose = () => {
      socket = null;
      options.onStatus?.(false);
      schedule();
    };
    // `onerror` luôn đi kèm `onclose`; nối lại ở `onclose` để không nối hai lần.
    socket.onerror = () => {};
  };

  const schedule = () => {
    if (stopped || timer) return;
    timer = setTimeout(() => {
      timer = null;
      connect();
    }, retryMs);
    retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
  };

  connect();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (socket) {
      socket.onclose = null;
      socket.close();
    }
  };
}

function parse(data: unknown): SeatAvailabilityMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const value = JSON.parse(data) as Partial<SeatAvailabilityMessage>;
    return value.type === 'availability' && typeof value.eventSessionId === 'string'
      ? (value as SeatAvailabilityMessage)
      : null;
  } catch {
    return null;
  }
}

/**
 * Suy ra gốc WebSocket từ gốc API khi không cấu hình riêng: cùng máy, cổng 8100, `http`→`ws`.
 * Đúng với dev (gateway 8080, realtime 8100 cùng một host). Qua tunnel thì cổng 8100 không mở —
 * kết nối hỏng và nơi gọi rơi về poll, không có gì vỡ.
 */
export function realtimeUrlFromApi(apiBaseUrl: string): string {
  // Regex chứ không `new URL()`: `URL` của React Native không có setter cho protocol/port.
  const match = /^(https?):\/\/([^/:?#]+)/i.exec(apiBaseUrl.trim());
  const [, protocol, host] = match ?? [];
  if (!protocol || !host) return '';
  const scheme = protocol.toLowerCase() === 'https' ? 'wss' : 'ws';
  return `${scheme}://${host}:8100`;
}
