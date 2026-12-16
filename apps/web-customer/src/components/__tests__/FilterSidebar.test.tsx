import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FilterSidebar, type FilterSidebarProps } from '../FilterSidebar';

function renderSidebar(props: Partial<FilterSidebarProps> = {}) {
  return render(
    <FilterSidebar
      when="all"
      price="all"
      city="all"
      cities={['Da Nang', 'Hà Nội']}
      linkWith={(patch) => `/events?${new URLSearchParams(patch as Record<string, string>)}`}
      filtered={false}
      {...props}
    />,
  );
}

// Nút bật/tắt chỉ hiện dưới 900px; jsdom không khớp media query nên nó display:none, và phần tử
// ẩn thì testing-library tính tên truy cập là rỗng — tìm theo thuộc tính thay vì theo tên.
const toggle = () => document.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
const body = () => document.getElementById(toggle().getAttribute('aria-controls')!)!;

describe('FilterSidebar — bật/tắt', () => {
  it('mặc định thu gọn, bấm thì mở rồi thu lại', () => {
    renderSidebar();
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(body()).toHaveAttribute('data-expanded', 'false');

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(body()).toHaveAttribute('data-expanded', 'true');

    fireEvent.click(toggle());
    expect(body()).toHaveAttribute('data-expanded', 'false');
  });

  it('badge đếm số bộ lọc đang bật trong khối, kèm "Xoá tất cả"', () => {
    renderSidebar({ when: 'today', city: 'Da Nang', filtered: true });
    expect(toggle()).toHaveTextContent('2');
    expect(toggle()).toHaveTextContent('2 đang chọn');
    expect(screen.getByRole('link', { name: 'Xoá tất cả', hidden: true })).toHaveAttribute(
      'href',
      '/events',
    );
  });

  it('không có bộ lọc thì không badge, không "Xoá tất cả"', () => {
    renderSidebar();
    expect(toggle()).not.toHaveTextContent(/\d/);
    expect(screen.queryByRole('link', { name: 'Xoá tất cả', hidden: true })).toBeNull();
  });
});

describe('FilterSidebar — tên thành phố', () => {
  it('hiện "Đà Nẵng" có dấu nhưng URL vẫn mang giá trị gốc', () => {
    renderSidebar({ city: 'Da Nang' });
    const link = screen.getByRole('link', { name: 'Đà Nẵng', hidden: true });
    expect(link).toHaveAttribute('href', '/events?city=Da+Nang&page=0');
    expect(link).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByText('Da Nang')).toBeNull();
  });
});
