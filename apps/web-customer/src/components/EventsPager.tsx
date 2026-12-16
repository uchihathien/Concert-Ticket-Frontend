'use client';

import { Paginator } from '@nexaticket/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DEFAULT_EVENT_PAGE_SIZE, EVENT_PAGE_SIZES } from '@/lib/event-paging';

/**
 * Phân trang của trang danh sách sự kiện.
 *
 * Trang danh sách là server component nên không truyền hàm dựng URL xuống đây được; nó truyền
 * chuỗi tham số hiện tại (đã bỏ `page`/`size`) và component tự ghép. Mỗi nút trang là một `<Link>`
 * thật — phân trang vẫn chạy ở backend, URL vẫn chia sẻ được.
 */
export function EventsPager({
  basePath,
  query,
  page,
  pageSize,
  total,
}: {
  basePath: string;
  /** Tham số bộ lọc hiện tại, không gồm `page` và `size`. */
  query: string;
  page: number;
  pageSize: number;
  total: number;
}) {
  const router = useRouter();

  const hrefFor = (target: number, size = pageSize) => {
    const params = new URLSearchParams(query);
    if (target > 0) params.set('page', String(target));
    if (size !== DEFAULT_EVENT_PAGE_SIZE) params.set('size', String(size));
    const search = params.toString();
    return search ? `${basePath}?${search}` : basePath;
  };

  return (
    <Paginator
      page={page}
      pageSize={pageSize}
      total={total}
      noun="sự kiện"
      pageSizeOptions={EVENT_PAGE_SIZES}
      // Đổi cỡ trang thì về trang đầu: giữ số trang cũ dễ rơi vào một trang không tồn tại.
      onPageSizeChange={(size) => router.push(hrefFor(0, size))}
      hrefFor={(target) => hrefFor(target)}
      renderLink={({ href, children, ...props }) => (
        <Link href={href} {...props}>
          {children}
        </Link>
      )}
    />
  );
}
