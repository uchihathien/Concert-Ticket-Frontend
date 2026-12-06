import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import '@nexaticket/tokens/tokens.css';
import '@nexaticket/tokens/admin.css';
import '@nexaticket/tokens/reset.css';
import '@nexaticket/tokens/framer.css';
import './tailwind.css';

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
      <body data-theme="framer">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
