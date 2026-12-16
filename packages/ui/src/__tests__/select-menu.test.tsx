import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SelectMenu } from '../components/SelectMenu';

const OPTIONS = [
  { value: 12, label: '12 / trang' },
  { value: 24, label: '24 / trang' },
  { value: 48, label: '48 / trang' },
];

function renderMenu(value = 24) {
  const onChange = vi.fn();
  render(
    <div>
      <SelectMenu label="Số dòng mỗi trang" options={OPTIONS} value={value} onChange={onChange} />
      <p>bên ngoài</p>
    </div>,
  );
  const button = screen.getByRole('button', { name: /Số dòng mỗi trang/ });
  return { button, onChange };
}

const activeOption = () => {
  const list = screen.getByRole('listbox');
  return document.getElementById(list.getAttribute('aria-activedescendant')!);
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SelectMenu', () => {
  it('nút mang tên ô và giá trị đang chọn; mở ra thì trỏ sẵn vào mục đang chọn', () => {
    const { button } = renderMenu();
    expect(button).toHaveAccessibleName('Số dòng mỗi trang: 24 / trang');
    expect(button).toHaveAttribute('aria-haspopup', 'listbox');

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox')).toHaveFocus();
    expect(activeOption()).toHaveTextContent('24 / trang');
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('24 / trang');
  });

  it('bàn phím: ↓ trên nút mở, ↑/Home/End di chuyển, Enter chọn, focus về nút', () => {
    const { button, onChange } = renderMenu();
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    const list = screen.getByRole('listbox');

    fireEvent.keyDown(list, { key: 'End' });
    expect(activeOption()).toHaveTextContent('48 / trang');
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    expect(activeOption()).toHaveTextContent('48 / trang');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(activeOption()).toHaveTextContent('12 / trang');
    fireEvent.keyDown(list, { key: 'ArrowUp' });
    expect(activeOption()).toHaveTextContent('12 / trang');

    fireEvent.keyDown(list, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(12);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('chọn lại giá trị đang có thì không gọi onChange', () => {
    const { button, onChange } = renderMenu();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('option', { name: '24 / trang' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Esc đóng, trả focus về nút; Tab đóng mà không giành focus', () => {
    const { button, onChange } = renderMenu();
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button).toHaveFocus();

    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Tab' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('bấm ra ngoài thì đóng, bấm trong danh sách thì không', () => {
    const { button } = renderMenu();
    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByRole('listbox'));
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByText('bên ngoài'));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('gõ chữ cái nhảy tới mục khớp, không phân biệt dấu', () => {
    render(
      <SelectMenu
        label="Thành phố"
        options={[
          { value: 'all', label: 'Toàn quốc' },
          { value: 'Da Nang', label: 'Đà Nẵng' },
          { value: 'Hà Nội', label: 'Hà Nội' },
        ]}
        value="all"
        onChange={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button'));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'd' });
    expect(activeOption()).toHaveTextContent('Đà Nẵng');
  });

  it('sát đáy màn hình thì popover lật lên trên', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 700,
      bottom: 736,
      left: 0,
      right: 100,
      width: 100,
      height: 36,
      x: 0,
      y: 700,
      toJSON: () => ({}),
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(150);
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });

    const { button } = renderMenu();
    fireEvent.click(button);
    expect(screen.getByRole('listbox')).toHaveAttribute('data-placement', 'top');
  });
});
