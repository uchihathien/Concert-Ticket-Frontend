/* eslint-disable no-restricted-properties -- test của chính kho slug sự kiện công khai trong localStorage (saved-events.ts); không có token nào ở đây. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: { state: 'anonymous' as 'unknown' | 'authenticated' | 'anonymous' },
  merge: vi.fn<(client: unknown, slugs: string[]) => Promise<string[]>>(),
  save: vi.fn<(client: unknown, slug: string) => Promise<string[]>>(),
  unsave: vi.fn<(client: unknown, slug: string) => Promise<string[]>>(),
}));

vi.mock('@nexaticket/auth/client', () => ({
  useSessionState: () => ({ state: mocks.session.state, refresh: () => {} }),
}));
vi.mock('@nexaticket/ts-sdk', () => ({
  mergeSavedEvents: mocks.merge,
  saveEvent: mocks.save,
  unsaveEvent: mocks.unsave,
}));
vi.mock('@/lib/api-client', () => ({ apiClient: {} }));

const STORAGE_KEY = 'nexaticket.savedEvents.v1';

/**
 * Module giữ một snapshot ở module scope — nạp lại cho mỗi test để test này không thấy dữ liệu
 * test trước để lại.
 */
async function freshHook() {
  vi.resetModules();
  const { useSavedEvents } = await import('../saved-events');
  return renderHook(() => useSavedEvents());
}

beforeEach(() => {
  window.localStorage.clear();
  mocks.session.state = 'anonymous';
  mocks.merge.mockReset();
  mocks.save.mockReset();
  mocks.unsave.mockReset();
});

describe('useSavedEvents', () => {
  it('lưu rồi bỏ lưu một sự kiện, mới nhất lên đầu, ghi xuống localStorage', async () => {
    const { result } = await freshHook();
    expect(result.current.slugs).toEqual([]);

    act(() => result.current.toggle('a'));
    act(() => result.current.toggle('b'));
    expect(result.current.slugs).toEqual(['b', 'a']);
    expect(result.current.isSaved('a')).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual(['b', 'a']);

    act(() => result.current.toggle('a'));
    expect(result.current.slugs).toEqual(['b']);
    act(() => result.current.remove('b'));
    expect(result.current.slugs).toEqual([]);
  });

  it('giữ tối đa 60 sự kiện, bỏ cái cũ nhất', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Array.from({ length: 60 }, (_, i) => `e${i}`)),
    );
    const { result } = await freshHook();
    act(() => result.current.toggle('moi'));
    expect(result.current.slugs).toHaveLength(60);
    expect(result.current.slugs[0]).toBe('moi');
    expect(result.current.slugs).not.toContain('e59');
  });

  it('dữ liệu hỏng hoặc sai kiểu trong localStorage không làm sập trang', async () => {
    window.localStorage.setItem(STORAGE_KEY, '{không phải json');
    expect((await freshHook()).result.current.slugs).toEqual([]);

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(['ok', 42, null, { x: 1 }]));
    expect((await freshHook()).result.current.slugs).toEqual(['ok']);

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ a: 1 }));
    expect((await freshHook()).result.current.slugs).toEqual([]);
  });

  it('localStorage đầy (chế độ riêng tư) thì danh sách vẫn đúng trong phiên', async () => {
    const { result } = await freshHook();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    act(() => result.current.toggle('a'));
    expect(result.current.slugs).toEqual(['a']);
  });

  it('tab khác lưu thì tab này cập nhật theo sự kiện storage', async () => {
    const { result } = await freshHook();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(['tu-tab-khac']));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });
    expect(result.current.slugs).toEqual(['tu-tab-khac']);

    // Sự kiện của khoá khác thì bỏ qua.
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(['x']));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'khoa-khac' }));
    });
    expect(result.current.slugs).toEqual(['tu-tab-khac']);
  });

  it('chưa đăng nhập thì không gọi server', async () => {
    const { result } = await freshHook();
    act(() => result.current.toggle('a'));
    expect(mocks.merge).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });
});

describe('useSavedEvents — đồng bộ khi đã đăng nhập', () => {
  it('vừa đăng nhập: gộp danh sách trên máy lên server rồi nhận lại bản đã gộp', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(['tren-may']));
    mocks.session.state = 'authenticated';
    mocks.merge.mockResolvedValue(['tu-dien-thoai', 'tren-may']);

    const { result } = await freshHook();

    await waitFor(() => expect(result.current.slugs).toEqual(['tu-dien-thoai', 'tren-may']));
    expect(mocks.merge).toHaveBeenCalledTimes(1);
    expect(mocks.merge.mock.calls[0]?.[1]).toEqual(['tren-may']);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual(['tu-dien-thoai', 'tren-may']);
  });

  it('sau khi gộp: lưu/bỏ lưu cập nhật ngay trên máy và gửi lên server', async () => {
    mocks.session.state = 'authenticated';
    mocks.merge.mockResolvedValue(['a']);
    mocks.save.mockResolvedValue(['b', 'a']);
    mocks.unsave.mockResolvedValue(['b']);
    const { result } = await freshHook();
    await waitFor(() => expect(result.current.slugs).toEqual(['a']));

    act(() => result.current.toggle('b'));
    expect(result.current.slugs).toEqual(['b', 'a']);
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({}, 'b'));

    act(() => result.current.remove('a'));
    expect(result.current.slugs).toEqual(['b']);
    await waitFor(() => expect(mocks.unsave).toHaveBeenCalledWith({}, 'a'));
  });

  it('server lỗi: giữ nguyên bản trên máy', async () => {
    mocks.session.state = 'authenticated';
    mocks.merge.mockResolvedValue([]);
    mocks.save.mockRejectedValue(new Error('mạng'));
    const { result } = await freshHook();
    await waitFor(() => expect(mocks.merge).toHaveBeenCalled());

    act(() => result.current.toggle('x'));
    await waitFor(() => expect(mocks.save).toHaveBeenCalled());
    expect(result.current.slugs).toEqual(['x']);
  });
});

