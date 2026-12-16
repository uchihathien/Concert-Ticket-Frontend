import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Paginator, pageSlots, usePagedRows } from '../components/Paginator';

describe('pageSlots', () => {
  it('ít trang: hiện đủ', () => {
    expect(pageSlots(0, 5)).toEqual([0, 1, 2, 3, 4]);
  });

  it('đầu dãy: 1 2 3 4 5 … 15 như bản đề xuất', () => {
    expect(pageSlots(0, 15)).toEqual([0, 1, 2, 3, 4, 'gap', 14]);
  });

  it('giữa dãy: trang đầu, ba trang quanh trang hiện tại, trang cuối', () => {
    expect(pageSlots(7, 15)).toEqual([0, 'gap', 6, 7, 8, 'gap', 14]);
  });

  it('cuối dãy', () => {
    expect(pageSlots(14, 15)).toEqual([0, 'gap', 10, 11, 12, 13, 14]);
  });

  it('nhiều trang thì dãy luôn đủ 7 ô — các nút không nhảy chỗ khi chuyển trang', () => {
    for (let page = 0; page < 30; page += 1) expect(pageSlots(page, 30)).toHaveLength(7);
  });
});

describe('Paginator', () => {
  it('tóm tắt khoảng đang xem, tổng và số trang; trang hiện tại được đánh dấu', () => {
    render(<Paginator page={0} pageSize={10} total={150} noun="sự kiện" onPageChange={vi.fn()} />);
    expect(screen.getByText('Hiển thị 1–10 / 150 sự kiện · 15 trang')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trang 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Trang 15' })).toBeInTheDocument();
    // Trang đầu: không có nút lùi bấm được.
    expect(screen.queryByRole('button', { name: 'Trang trước' })).toBeNull();
  });

  it('bấm số trang / trang sau gọi onPageChange với trang tính từ 0', () => {
    const onPageChange = vi.fn();
    render(<Paginator page={2} pageSize={10} total={95} onPageChange={onPageChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Trang 5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(onPageChange.mock.calls).toEqual([[4], [3]]);
    expect(screen.getByText(/Hiển thị 21–30 \/ 95/)).toBeInTheDocument();
  });

  it('trang cuối hiện đúng số dòng còn lại', () => {
    render(<Paginator page={9} pageSize={10} total={95} onPageChange={vi.fn()} />);
    expect(screen.getByText(/Hiển thị 91–95 \/ 95/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trang sau' })).toBeNull();
  });

  it('chế độ liên kết: mỗi trang là một đường dẫn thật', () => {
    render(<Paginator page={1} pageSize={24} total={152} hrefFor={(p) => `/events?page=${p}`} />);
    expect(screen.getByRole('link', { name: 'Trang 7' })).toHaveAttribute('href', '/events?page=6');
    expect(screen.getByRole('link', { name: 'Trang trước' })).toHaveAttribute(
      'href',
      '/events?page=0',
    );
  });

  it('chọn số dòng mỗi trang', () => {
    const onPageSizeChange = vi.fn();
    render(
      <Paginator
        page={0}
        pageSize={10}
        total={150}
        pageSizeOptions={[10, 20, 50]}
        onPageChange={vi.fn()}
        onPageSizeChange={onPageSizeChange}
      />,
    );
    const button = screen.getByRole('button', { name: 'Số dòng mỗi trang: 10 / trang' });
    fireEvent.click(button);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('10 / trang');

    fireEvent.click(screen.getByRole('option', { name: '50 / trang' }));
    // Giá trị trả về vẫn là số, như `<select>` cũ sau `Number(...)`.
    expect(onPageSizeChange).toHaveBeenCalledWith(50);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('một trang: chỉ có dòng tóm tắt, không có dãy nút', () => {
    render(<Paginator page={0} pageSize={10} total={4} onPageChange={vi.fn()} />);
    expect(screen.getByText('Hiển thị 1–4 / 4 bản ghi')).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});

describe('usePagedRows', () => {
  const rows = Array.from({ length: 23 }, (_, i) => i);

  it('cắt trang theo cỡ trang, đổi cỡ thì về trang đầu', () => {
    const { result } = renderHook(() => usePagedRows(rows));
    expect(result.current.pageRows).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    act(() => result.current.paginator.onPageChange(2));
    expect(result.current.pageRows).toEqual([20, 21, 22]);
    act(() => result.current.paginator.onPageSizeChange(20));
    expect(result.current.paginator.page).toBe(0);
    expect(result.current.pageRows).toHaveLength(20);
  });

  it('bộ lọc đổi thì về trang đầu', () => {
    const { result, rerender } = renderHook(
      ({ filter }) => usePagedRows(rows, { resetKey: filter }),
      {
        initialProps: { filter: 'a' },
      },
    );
    act(() => result.current.paginator.onPageChange(2));
    rerender({ filter: 'b' });
    expect(result.current.paginator.page).toBe(0);
  });

  it('danh sách co lại thì không đứng ở trang trống', () => {
    const { result, rerender } = renderHook(({ list }) => usePagedRows(list), {
      initialProps: { list: rows },
    });
    act(() => result.current.paginator.onPageChange(2));
    rerender({ list: rows.slice(0, 5) });
    expect(result.current.paginator.page).toBe(0);
    expect(result.current.pageRows).toEqual([0, 1, 2, 3, 4]);
  });
});
