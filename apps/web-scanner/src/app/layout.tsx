import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import '@nexaticket/tokens/tokens.css';
import '@nexaticket/tokens/reset.css';
import '@nexaticket/tokens/framer.css';
import './scanner-theme.css';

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
      <body data-theme="framer">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
