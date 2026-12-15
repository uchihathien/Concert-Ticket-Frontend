import '@testing-library/jest-dom/vitest';

/**
 * Node 25+ có sẵn biến toàn cục `localStorage` (cần `--localstorage-file` mới dùng được, không có
 * thì là `undefined`) và nó che mất `localStorage` của jsdom. Thay bằng một Storage trong bộ nhớ
 * để test chạy giống trình duyệt trên mọi phiên bản Node.
 */
// Kiểm môi trường test có Storage chưa, không phải mã ứng dụng đọc token — luật plan §4 vẫn áp cho src/.
// eslint-disable-next-line no-restricted-properties
if (typeof window !== 'undefined' && !window.localStorage) {
  const data = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, String(value)),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
}
