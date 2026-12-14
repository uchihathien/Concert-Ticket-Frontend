import { createAuthMiddleware } from '@nexaticket/auth/middleware';
import { nexaAuthEdge } from '@/auth.edge';

/**
 * Chỉ chặn ở mức "đã đăng nhập hay chưa".
 *
 * Quyền theo tổ chức do backend quyết định (TenantFilter trả 404 nếu không phải thành viên).
 * Kiểm lại ở middleware là tạo điểm tin cậy thứ hai, sớm muộn cũng lệch với điểm thật.
 */
export default createAuthMiddleware(nexaAuthEdge, {
  // '/auth' phải công khai: popup hạ cánh xuống '/auth/popup-done', và nếu người dùng huỷ
  // giữa chừng thì middleware sẽ đá popup sang '/login' — một trang đăng nhập lồng trong
  // popup đăng nhập.
  // sitemap/robots/ảnh chia sẻ là cho máy thu thập — chúng không bao giờ đăng nhập, nên chặn ở đây
  // là trả trang đăng nhập cho Google thay vì sitemap.
  publicPaths: [
    '/',
    '/events',
    '/login',
    '/auth',
    '/terms',
    '/privacy',
    '/support',
    '/me/saved',
    '/sitemap.xml',
    '/robots.txt',
    '/opengraph-image',
  ],
  signInPath: '/login',
});

/**
 * Middleware chỉ chạy trên các khu vực cần đăng nhập. Trước đây nó chạy trên MỌI đường dẫn trừ
 * danh sách công khai, nên một link gõ sai (`/khong-ton-tai`) bị đá sang trang đăng nhập thay vì
 * trang 404. Thêm khu vực riêng tư mới thì thêm vào đây.
 */
export const config = {
  matcher: ['/account/:path*', '/booking/:path*', '/me/:path*', '/orders/:path*'],
};
