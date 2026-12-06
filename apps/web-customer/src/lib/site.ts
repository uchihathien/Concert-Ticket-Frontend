/**
 * Thông tin công khai của site, đọc từ biến môi trường.
 *
 * Không viết cứng: URL gốc khác nhau giữa local, tunnel và production, còn thông tin doanh nghiệp
 * (tên công ty, MST, địa chỉ) là dữ liệu pháp lý — điền sai còn tệ hơn để trống, nên thiếu biến
 * nào thì dòng đó không hiện.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  process.env.AUTH_URL ??
  'http://localhost:3000'
).replace(/\/+$/, '');

export const SITE_NAME = 'NexaTicket';

export const SITE_DESCRIPTION =
  'Mua vé ca nhạc, sân khấu, thể thao và hội thảo trên NexaTicket: chọn khu, thanh toán chuyển khoản qua mã QR, nhận vé điện tử ngay.';

/** Ảnh chia sẻ mặc định (og:image) — đường dẫn tương đối, `metadataBase` ghép thành tuyệt đối. */
export const DEFAULT_OG_IMAGE = '/opengraph-image';

export interface BusinessInfo {
  companyName?: string;
  taxCode?: string;
  address?: string;
  hotline?: string;
  email?: string;
  /** Link xác nhận "Đã thông báo Bộ Công Thương" do Bộ cấp. */
  moitNoticeUrl?: string;
}

export function businessInfo(): BusinessInfo {
  const pick = (value: string | undefined) => (value && value.trim() ? value.trim() : undefined);
  return {
    companyName: pick(process.env.NEXT_PUBLIC_COMPANY_NAME),
    taxCode: pick(process.env.NEXT_PUBLIC_COMPANY_TAX_CODE),
    address: pick(process.env.NEXT_PUBLIC_COMPANY_ADDRESS),
    hotline: pick(process.env.NEXT_PUBLIC_SUPPORT_HOTLINE),
    email: pick(process.env.NEXT_PUBLIC_SUPPORT_EMAIL),
    moitNoticeUrl: pick(process.env.NEXT_PUBLIC_MOIT_NOTICE_URL),
  };
}
