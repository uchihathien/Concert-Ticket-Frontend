import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import '@nexaticket/tokens/tokens.css';
import '@nexaticket/tokens/reset.css';
// Tông Framer đen/trắng của app Scanner — phải nằm sau tokens.css để ghi đè.
import './scanner-theme.css';

/** Inter — cùng font với web khách hàng (tông Framer chung của cả hệ thống). */
const inter = Inter({
  subsets: ['latin', 'vietnamese'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'NexaTicket — Soát vé',
  description: 'Soát vé',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" data-app="scanner" className={inter.variable}>
      {/* Tông Framer chung với web khách: nút viên thuốc, ô nhập than chì (packages/ui primitives). */}
      <body data-theme="framer">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
