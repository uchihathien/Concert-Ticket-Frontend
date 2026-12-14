import { mergeSavedEvents, saveEvent, unsaveEvent } from '@nexaticket/ts-sdk';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { api } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';

/**
 * Sự kiện đã lưu.
 *
 * Chưa đăng nhập: chỉ nằm trên máy. Đã đăng nhập: bản trên máy là bộ đệm, bản chuẩn ở
 * `/v1/me/saved-events` — cùng danh sách với web. Vừa đăng nhập thì danh sách trên máy được gộp
 * lên server (chỉ thêm, không xoá) rồi nhận lại bản đã gộp. Cùng cách làm với
 * `apps/web-customer/src/lib/saved-events.ts`.
 *
 * Chỉ lưu `slug`: SecureStore trên iOS giới hạn ~2 KB mỗi giá trị. 60 slug (~30 byte/slug) còn xa
 * trần đó; tên, ảnh, ngày diễn tải lại từ API công khai lúc mở danh sách — nên cũng luôn mới.
 */
const STORAGE_KEY = 'nexaticket.savedEvents.v1';
const MAX_SAVED = 60;

interface SavedEventsState {
  slugs: string[];
  ready: boolean;
  isSaved: (slug: string) => boolean;
  toggle: (slug: string) => void;
  remove: (slug: string) => void;
}

const SavedEventsContext = createContext<SavedEventsState | null>(null);

async function readSlugs(): Promise<string[]> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(STORAGE_KEY) : await SecureStore.getItemAsync(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

async function writeSlugs(slugs: string[]) {
  const raw = JSON.stringify(slugs);
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(STORAGE_KEY, raw);
    else await SecureStore.setItemAsync(STORAGE_KEY, raw);
  } catch {
    // Ghi hỏng thì danh sách vẫn đúng trong phiên này; chỉ mất khi mở lại app.
  }
}

export function SavedEventsProvider({ children }: { children: ReactNode }) {
  const [slugs, setSlugs] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const { ready: authReady, signedIn } = useMobileAuth();
  const slugsRef = useRef<string[]>([]);
  const synced = useRef(false);
  // Mỗi thao tác tăng số này; kết quả server của thao tác cũ hơn không được đè thao tác mới.
  const generation = useRef(0);

  const replace = useCallback((value: string[]) => {
    slugsRef.current = value;
    setSlugs(value);
    void writeSlugs(value);
  }, []);

  useEffect(() => {
    let active = true;
    void readSlugs().then((value) => {
      if (!active) return;
      slugsRef.current = value;
      setSlugs(value);
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  // Gộp lên server một lần mỗi lần đăng nhập; đăng xuất thì lần sau gộp lại từ đầu.
  useEffect(() => {
    if (!ready || !authReady) return;
    if (!signedIn) {
      synced.current = false;
      return;
    }
    if (synced.current) return;
    let active = true;
    const started = generation.current;
    mergeSavedEvents(api, slugsRef.current)
      .then((value) => {
        if (!active) return;
        synced.current = true;
        if (generation.current === started) replace(value);
      })
      .catch(() => {
        // Lỗi mạng: vẫn dùng bản trên máy, lần mở app sau thử lại.
      });
    return () => { active = false; };
  }, [ready, authReady, signedIn, replace]);

  const update = useCallback((next: (current: string[]) => string[], call: (slug: string) => Promise<string[]>, slug: string) => {
    const mine = ++generation.current;
    replace(next(slugsRef.current));
    if (!synced.current) return;
    call(slug)
      .then((value) => {
        if (generation.current === mine) replace(value);
      })
      .catch(() => {
        // Giữ bản trên máy; lần gộp sau sẽ đẩy những gì đã lưu lên lại.
      });
  }, [replace]);

  const value = useMemo<SavedEventsState>(() => ({
    slugs,
    ready,
    isSaved: (slug) => slugs.includes(slug),
    // Mới lưu đứng đầu; quá trần thì bỏ cái cũ nhất.
    toggle: (slug) => {
      const saving = !slugsRef.current.includes(slug);
      update(
        (current) => (saving ? [slug, ...current].slice(0, MAX_SAVED) : current.filter((item) => item !== slug)),
        (value) => (saving ? saveEvent(api, value) : unsaveEvent(api, value)),
        slug,
      );
    },
    remove: (slug) => update((current) => current.filter((item) => item !== slug), (value) => unsaveEvent(api, value), slug),
  }), [slugs, ready, update]);

  return <SavedEventsContext.Provider value={value}>{children}</SavedEventsContext.Provider>;
}

export function useSavedEvents() {
  const state = useContext(SavedEventsContext);
  if (!state) throw new Error('useSavedEvents must be used within SavedEventsProvider');
  return state;
}
