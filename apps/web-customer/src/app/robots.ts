import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

/** Cho thu thập trang công khai; chặn các trang riêng của tài khoản và luồng mua. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/me/', '/account', '/orders/', '/booking/', '/login', '/auth/', '/api/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
