/**
 * Màu và kích thước cho các màn đăng nhập của app.
 *
 * Khớp từng giá trị với theme Keycloak `nexaticket` (tông Framer đen/trắng, cùng web) mà app mở
 * trong trình duyệt khi bấm "Đăng nhập": deploy/keycloak/themes/nexaticket/login/resources/css/nexaticket.css
 *
 * Màn hình của app và trang Keycloak nối tiếp nhau trong vài giây, nên phải cùng nền, cùng nút, cùng
 * ô nhập; lệch một màu là người dùng thấy "nhảy". Đổi màu thì đổi cả file CSS của theme cho khớp.
 */
const shared = {
  /** Nút chính = nút `size="lg"` của web và `#kc-login` của theme. */
  buttonHeight: 52,
  buttonFont: 17,
  /** Ô nhập ≥ 48px, chữ 16px — cùng mức với theme. */
  inputHeight: 52,
  inputFont: 16,
  /** Tiêu đề = `#kc-page-title`. */
  titleFont: 26,
  /** Logo lockup chữ sáng 408×128 — cao 36 như trên trang Keycloak. */
  logoHeight: 36,
  logoWidth: Math.round((36 * 408) / 128),
};

/** Tông Framer — `--nt-*` của theme `nexaticket` (= framer-theme.css của web). */
const framer = {
  ...shared,
  /** Trên điện thoại trang Keycloak lấy màu thẻ (`--nt-surface`) làm nền. */
  screen: '#141414',
  inset: '#1C1C1C',
  border: '#262626',
  inputBorder: 'transparent',
  text: '#FFFFFF',
  muted: '#999999',
  placeholder: '#737373',
  primary: '#FFFFFF',
  primaryInk: '#000000',
  /** Nút phụ than chì không viền, như `.secondary` của web dưới Framer. */
  secondaryBg: '#1C1C1C',
  secondaryBorder: 'transparent',
  secondaryText: '#FFFFFF',
  /** Màu duy nhất của Framer — chỉ cho link. */
  link: '#0099FF',
  danger: '#FF8A80',
  radius: 12,
  /** Nút viên thuốc. */
  buttonRadius: 100,
  fontRegular: 'Inter_400Regular',
  fontMedium: 'Inter_500Medium',
  fontSemiBold: 'Inter_600SemiBold',
  fontBold: 'Inter_700Bold',
};

/** Cả app khách lẫn app nhân viên dùng chung tông Framer của web. */
export const loginTheme = framer;

/** Lấy từ @nexaticket/brand — một nguồn logo cho cả web, app và theme Keycloak (xem README của gói). */
export { default as brandLogo } from '@nexaticket/brand/logo-dark.png';
