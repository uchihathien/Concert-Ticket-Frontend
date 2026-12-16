import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CityPicker } from '../CityPicker';

const push = vi.fn();
let search = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => search,
}));

const CITIES = ['Đà Lạt', 'Da Nang', 'Hải Phòng', 'Hà Nội'];

function renderPicker(city?: string) {
  search = new URLSearchParams(city ? { city } : {});
  render(
    <div>
      <CityPicker cities={CITIES} />
      <p>bên ngoài</p>
    </div>,
  );
  return screen.getByRole('button', { name: /Chọn thành phố/ });
}

const optionNames = () => screen.getAllByRole('option').map((option) => option.textContent);

beforeEach(() => {
  push.mockReset();
});

describe('CityPicker', () => {
  it('"Toàn quốc" đứng đầu, "Da Nang" hiện thành "Đà Nẵng"', () => {
    fireEvent.click(renderPicker());
    expect(optionNames()).toEqual(['Toàn quốc', 'Đà Lạt', 'Đà Nẵng', 'Hải Phòng', 'Hà Nội']);
  });

  it('nút hiện tên có dấu của thành phố đang chọn, mục đó được đánh dấu', () => {
    const button = renderPicker('Da Nang');
    expect(button).toHaveTextContent('Đà Nẵng');

    fireEvent.click(button);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Đà Nẵng');
  });

  it('chọn bằng chuột: điều hướng với giá trị gốc rồi đóng', () => {
    fireEvent.click(renderPicker());
    fireEvent.click(screen.getByRole('option', { name: 'Đà Nẵng' }));

    expect(push).toHaveBeenCalledWith('/events?city=Da%20Nang');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('"Toàn quốc" về /events, chọn lại mục đang chọn thì không điều hướng', () => {
    fireEvent.click(renderPicker('Hà Nội'));
    fireEvent.click(screen.getByRole('option', { name: 'Toàn quốc' }));
    expect(push).toHaveBeenLastCalledWith('/events');

    push.mockReset();
    fireEvent.click(screen.getByRole('button', { name: /Chọn thành phố/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Hà Nội' }));
    expect(push).not.toHaveBeenCalled();
  });

  it('bàn phím: ↓ mở, ↓/End di chuyển, Enter chọn, focus về nút', () => {
    const button = renderPicker();
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    const list = screen.getByRole('listbox');
    expect(list).toHaveFocus();
    expect(list.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'Toàn quốc' }).id,
    );

    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(list.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'Đà Nẵng' }).id,
    );
    fireEvent.keyDown(list, { key: 'Enter' });

    expect(push).toHaveBeenCalledWith('/events?city=Da%20Nang');
    expect(button).toHaveFocus();
  });

  it('gõ chữ cái nhảy tới thành phố không cần dấu', () => {
    fireEvent.click(renderPicker());
    const list = screen.getByRole('listbox');
    fireEvent.keyDown(list, { key: 'h' });
    expect(list.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'Hải Phòng' }).id,
    );
  });

  it('Esc đóng và trả focus về nút', () => {
    const button = renderPicker();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button).toHaveFocus();
    expect(push).not.toHaveBeenCalled();
  });

  it('bấm ra ngoài thì đóng', () => {
    fireEvent.click(renderPicker());
    fireEvent.pointerDown(screen.getByText('bên ngoài'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
