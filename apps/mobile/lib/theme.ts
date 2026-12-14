/**
 * Bảng màu của app nhân viên (Organizer, Scanner, Superadmin) — tông Framer đen/trắng, CÙNG giá trị
 * với web khách hàng (framer-theme.css), các web quản trị và app khách, để cả hệ thống một tông.
 *
 * React Native không đọc được CSS custom property, nên đây là bản sao có chủ đích — đổi tông thì
 * đổi cả các file theme của web.
 */
export const theme = {
  canvas: '#090909', // nền màn hình
  bg: '#050505', // header, thanh mục
  surface: '#141414', // thẻ
  border: '#262626',
  line: '#1c1c1c', // đường kẻ header
  hover: '#1c1c1c',
  text: '#ffffff',
  muted: '#999999',
  label: '#b3b3b3', // nhãn ô nhập
  primary: '#ffffff', // nền nút, mục đang chọn
  primaryPressed: '#e5e5e5',
  primaryInk: '#000000', // chữ trên nút trắng — 21:1
  primaryText: '#ffffff', // link, nhấn
  primarySoft: '#1c1c1c', // nền mục nav đang chọn
  accent: '#1c1c1c',
  accentInk: '#ffffff',
  inputBg: '#1c1c1c',
  inputBorder: '#333333',
  successText: '#4ade80',
  warnText: '#fbbf24',
  danger: '#c53030',
  dangerText: '#ff8a80',
  dangerSoft: '#2a201d',
  dangerBorder: '#b8624c',
  radius: 12,
  radiusLg: 16,
} as const;
