/**
 * Trang công khai chỉ có trên web (Điều khoản, Chính sách bảo mật) — app mở bằng trình duyệt thay vì
 * chép nội dung pháp lý vào app, để hai bên không bao giờ hiện hai bản khác nhau.
 *
 * `EXPO_PUBLIC_WEB_URL` khi có; không thì suy từ gốc API (cùng máy, cổng 3000 của web-customer).
 */
const apiBase = process.env.EXPO_PUBLIC_API_BASE_URL ?? (__DEV__ ? 'http://localhost:8080' : '');

function deriveWebBase(): string {
  const configured = process.env.EXPO_PUBLIC_WEB_URL;
  if (configured) return configured.replace(/\/$/, '');
  const match = /^(https?:\/\/[^/:?#]+)(:\d+)?/i.exec(apiBase);
  return match ? `${match[1]}:3000` : __DEV__ ? 'http://localhost:3000' : '';
}

export const webBaseUrl = deriveWebBase();
export const termsUrl = `${webBaseUrl}/terms`;
export const privacyUrl = `${webBaseUrl}/privacy`;
