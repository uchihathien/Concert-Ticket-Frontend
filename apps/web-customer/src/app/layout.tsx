import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { DEFAULT_OG_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/site';
import { Providers } from './providers';
import '@nexaticket/tokens/tokens.css';
import '@nexaticket/tokens/reset.css';
// Sau reset: tiện ích của Tailwind phải thắng được nền của reset khi hai bên cùng nhắm một thứ.
// Tông xanh lá + xanh chanh, đồng nhất với các trang còn lại. Phải nằm SAU tokens.css.
import './customer-theme.css';
// Tông Framer (design-md/framer) cho TOÀN BỘ web khách hàng: `<body data-theme='framer'>` bên dưới.
// customer-theme.css (xanh chanh) vẫn nạp trước làm giá trị gốc cho các token Framer không đè.
import './framer-theme.css';
import './tailwind.css';

/**
 * Inter cho tông Framer: thiết kế gốc dùng GT Walsheim (độc quyền) cho tiêu đề và Inter cho chữ
 * thường; DESIGN.md chấp nhận Inter nét đậm + giãn chữ âm làm bản thay cho tiêu đề.
 *
 * Bản variable kèm trục `opsz`: ở cỡ lớn trình duyệt tự chuyển sang dáng Display (khít hơn, nét
 * mảnh hơn), nên tiêu đề 100px+ không cần một font thứ hai. Có subset `vietnamese` — thiếu nó thì
 * dấu thanh rơi về font hệ thống, chữ "Đêm nay" lẫn hai kiểu chữ trong một từ.
 *
 * Chỉ khai biến `--font-inter` trên `<html>`, KHÔNG gán cho `body`: phạm vi Framer tự chọn font
 * qua `--nt-font`, các trang chưa đổi tông giữ nguyên như cũ.
 */
const inter = Inter({
  subsets: ['latin', 'vietnamese'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-inter',
});

/**
 * Metadata gốc. `metadataBase` để mọi URL tương đối (og:image, canonical) thành tuyệt đối —
 * thiếu nó thì Facebook/Zalo không tải được ảnh chia sẻ.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'NexaTicket — Vé ca nhạc, sân khấu, thể thao',
    template: '%s',
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: 'website',
    locale: 'vi_VN',
    siteName: SITE_NAME,
    title: 'NexaTicket — Vé ca nhạc, sân khấu, thể thao',
    description: SITE_DESCRIPTION,
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: 'NexaTicket' }],
  },
  twitter: {
    card: 'summary_large_image',
    images: [DEFAULT_OG_IMAGE],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={inter.variable}>
      <body data-theme="framer">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
