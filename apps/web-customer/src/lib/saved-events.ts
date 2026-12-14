'use client';

import { useSessionState } from '@nexaticket/auth/client';
import { mergeSavedEvents, saveEvent, unsaveEvent } from '@nexaticket/ts-sdk';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { apiClient } from '@/lib/api-client';

/**
 * Sự kiện đã lưu.
 *
 * Chưa đăng nhập: chỉ nằm trong trình duyệt (localStorage). Đã đăng nhập: localStorage là bộ đệm,
 * bản chuẩn ở `/v1/me/saved-events` — nên lưu trên web thì app điện thoại cũng thấy và ngược lại.
 * Lúc vừa đăng nhập, danh sách trên máy được **gộp** lên server (chỉ thêm, không xoá), rồi máy nhận
 * lại danh sách đã gộp.
 *
 * Chỉ lưu `slug`; tên, ảnh, giá, ngày diễn tải lại từ API công khai lúc hiển thị nên luôn mới.
 */
const STORAGE_KEY = 'nexaticket.savedEvents.v1';
const MAX_SAVED = 60;
const EMPTY: string[] = [];

const listeners = new Set<() => void>();
let snapshot: string[] | null = null;

function read(): string[] {
  if (snapshot) return snapshot;
  try {
    // eslint-disable-next-line no-restricted-properties -- chỉ lưu slug sự kiện công khai, không phải token; quy tắc plan §4 nhắm vào access token.
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    snapshot = Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    snapshot = [];
  }
  return snapshot;
}

function write(next: string[]) {
  snapshot = next;
  try {
    // eslint-disable-next-line no-restricted-properties -- chỉ lưu slug sự kiện công khai, không phải token; quy tắc plan §4 nhắm vào access token.
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Chế độ riêng tư / hết dung lượng: danh sách vẫn đúng trong phiên này.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Lưu ở tab khác thì tab này cập nhật theo.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    snapshot = null;
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Đồng bộ với server chỉ chạy khi đã đăng nhập và đã gộp xong lần đầu. */
let synced = false;
let syncing: Promise<void> | null = null;
/** Mỗi thao tác tăng số này; kết quả server của thao tác cũ hơn không được đè lên thao tác mới. */
let generation = 0;

function syncOnce() {
  if (synced || syncing) return;
  const started = generation;
  syncing = mergeSavedEvents(apiClient, read())
    .then((slugs) => {
      synced = true;
      if (generation === started) write(slugs);
    })
    .catch(() => {
      // Lỗi mạng/hết phiên: vẫn dùng bản trên máy, lần mở trang sau thử lại.
    })
    .finally(() => {
      syncing = null;
    });
}

function remote(call: () => Promise<string[]>) {
  if (!synced) return;
  const mine = ++generation;
  void call()
    .then((slugs) => {
      if (generation === mine) write(slugs);
    })
    .catch(() => {
      // Giữ bản trên máy; lần gộp sau sẽ đẩy những gì đã lưu lên lại.
    });
}

/** Chỉ dành cho test: quên trạng thái đồng bộ. */
export function resetSavedEventsSync() {
  synced = false;
  syncing = null;
  generation = 0;
}

export function useSavedEvents() {
  // Server render: chưa biết localStorage → coi như rỗng; trình duyệt cập nhật ngay sau hydrate.
  const slugs = useSyncExternalStore(subscribe, read, () => EMPTY);
  const { state } = useSessionState();

  useEffect(() => {
    if (state === 'authenticated') syncOnce();
    // Đăng xuất: lần đăng nhập sau (có thể là tài khoản khác) phải gộp lại từ đầu.
    if (state === 'anonymous') synced = false;
  }, [state]);

  const toggle = useCallback((slug: string) => {
    const current = read();
    const saving = !current.includes(slug);
    generation++;
    write(saving ? [slug, ...current].slice(0, MAX_SAVED) : current.filter((item) => item !== slug));
    remote(() => (saving ? saveEvent(apiClient, slug) : unsaveEvent(apiClient, slug)));
  }, []);

  const remove = useCallback((slug: string) => {
    generation++;
    write(read().filter((item) => item !== slug));
    remote(() => unsaveEvent(apiClient, slug));
  }, []);

  return { slugs, isSaved: (slug: string) => slugs.includes(slug), toggle, remove };
}
