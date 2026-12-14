import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { realtimeUrlFromApi, subscribeSeatAvailability } from '../realtime/seat-availability';

class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  close() {
    this.closed = true;
  }
}

function socketAt(index: number): FakeSocket {
  const socket = FakeSocket.instances[index];
  if (!socket) throw new Error(`chưa có socket thứ ${index}`);
  return socket;
}

const SESSION = '11111111-1111-4111-8111-111111111111';

describe('subscribeSeatAvailability', () => {
  const original = (globalThis as { WebSocket?: unknown }).WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.instances = [];
    (globalThis as { WebSocket?: unknown }).WebSocket = FakeSocket;
  });

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as { WebSocket?: unknown }).WebSocket = original;
  });

  it('kết nối đúng đường dẫn và chỉ báo message của đúng suất', () => {
    const onChange = vi.fn();
    const onStatus = vi.fn();
    subscribeSeatAvailability({ baseUrl: 'ws://host:8100/', eventSessionId: SESSION, onChange, onStatus });

    const socket = socketAt(0);
    expect(socket.url).toBe(`ws://host:8100/ws/sessions/${SESSION}`);
    socket.onopen?.();
    expect(onStatus).toHaveBeenCalledWith(true);

    socket.onmessage?.({ data: JSON.stringify({ type: 'availability', eventSessionId: SESSION, version: 7 }) });
    socket.onmessage?.({ data: JSON.stringify({ type: 'availability', eventSessionId: 'khac', version: 8 }) });
    socket.onmessage?.({ data: 'không phải json' });
    socket.onmessage?.({ data: JSON.stringify({ type: 'khac', eventSessionId: SESSION }) });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ type: 'availability', eventSessionId: SESSION, version: 7 });
  });

  it('mất kết nối thì báo false và nối lại với độ trễ tăng dần', () => {
    const onStatus = vi.fn();
    subscribeSeatAvailability({ baseUrl: 'ws://host:8100', eventSessionId: SESSION, onChange: vi.fn(), onStatus });

    socketAt(0).onclose?.();
    expect(onStatus).toHaveBeenLastCalledWith(false);
    vi.advanceTimersByTime(999);
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(2);

    socketAt(1).onclose?.();
    vi.advanceTimersByTime(1_999);
    expect(FakeSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(3);
  });

  it('huỷ đăng ký thì đóng socket và không nối lại', () => {
    const stop = subscribeSeatAvailability({ baseUrl: 'ws://host:8100', eventSessionId: SESSION, onChange: vi.fn() });
    const socket = socketAt(0);
    stop();
    expect(socket.closed).toBe(true);
    socket.onclose?.();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it('không có WebSocket hoặc baseUrl rỗng thì không làm gì', () => {
    const stop = subscribeSeatAvailability({ baseUrl: '', eventSessionId: SESSION, onChange: vi.fn() });
    expect(FakeSocket.instances).toHaveLength(0);
    expect(() => stop()).not.toThrow();
  });
});

describe('realtimeUrlFromApi', () => {
  it.each([
    ['http://localhost:8080', 'ws://localhost:8100'],
    ['http://192.168.2.117:8080/', 'ws://192.168.2.117:8100'],
    ['https://api.example.vn/v1', 'wss://api.example.vn:8100'],
    ['', ''],
    ['không phải url', ''],
  ])('%s → %s', (input, expected) => {
    expect(realtimeUrlFromApi(input)).toBe(expected);
  });
});
