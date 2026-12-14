import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import '@nexaticket/tokens/tokens.css';
// Nền sáng + primary indigo cho khu quản trị. Xem ghi chú ở `web-admin/src/app/layout.tsx`.
import '@nexaticket/tokens/admin.css';
import '@nexaticket/tokens/reset.css';
// Tông tối xanh lá + xanh chanh, cùng web Tổ chức và các app. Phải nằm SAU admin.css để ghi đè.
import './platform-theme.css';
import './tailwind.css';

/** Xem `web-admin/src/app/layout.tsx` để biết vì sao font phải nạp ở đây. */
const inter = Inter({
  subsets: ['latin', 'vietnamese'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'NexaTicket — Quản trị nền tảng',
  description: 'Quản trị nền tảng',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" data-app="platform" className={inter.variable}>
      {/* Tông Framer chung với web khách: nút viên thuốc, ô nhập than chì (packages/ui primitives). */}
      <body data-theme="framer">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
