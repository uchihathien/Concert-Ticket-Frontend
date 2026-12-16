import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CITY_SEARCH_MIN, MobileMenu } from '../MobileMenu';
import { DISMISS_DISTANCE } from '../useBottomSheet';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

const CITIES = ['Hà Nội', 'Hồ Chí Minh', 'Đà Nẵng'];
const MANY_CITIES = [
  'Hà Nội',
  'Hồ Chí Minh',
  'Đà Nẵng',
  'Hải Phòng',
  'Cần Thơ',
  'Huế',
  'Nha Trang',
  'Đà Lạt',
  'Vũng Tàu',
];

/** Nút hamburger chỉ hiện dưới 900px; jsdom không khớp media query nên nó display:none. */
const burger = () => screen.getByLabelText('Mở menu');

function openMenu(cities = CITIES) {
  render(<MobileMenu cities={cities} organizerUrl="https://organizer.example" />);
  fireEvent.click(burger());
  const dialog = document.querySelector('dialog')!;
  const body = screen.getByTestId('drawer-body');
  return { dialog, body };
}

/**
 * Vuốt ngang từ `from` tới `to` (clientX). jsdom đóng dấu `event.timeStamp` bằng `Date.now()`,
 * nên muốn điều khiển vận tốc thì bật fake timers và cho `stepMs`.
 */
function swipeX(target: Element, from: number, to: number, { steps = 4, stepMs = 0, y = 200 } = {}) {
  fireEvent.touchStart(target, { touches: [{ clientX: from, clientY: y }] });
  for (let i = 1; i <= steps; i += 1) {
    if (stepMs) vi.advanceTimersByTime(stepMs);
    const x = from + ((to - from) * i) / steps;
    fireEvent.touchMove(target, { touches: [{ clientX: x, clientY: y }] });
  }
}

function release(target: Element) {
  fireEvent.touchEnd(target, { touches: [] });
}

beforeEach(() => {
  window.scrollTo = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('MobileMenu — drawer trái', () => {
  it('không còn thanh kéo ngang ở đỉnh', () => {
    const { dialog } = openMenu();
    expect(dialog.querySelector('[data-sheet-handle]')).toBeNull();
  });

  it('vuốt sang trái quá ngưỡng thì đóng', () => {
    const { dialog, body } = openMenu();
    expect(dialog.open).toBe(true);

    swipeX(body, 300, 300 - (DISMISS_DISTANCE + 40));
    release(body);

    expect(dialog.open).toBe(false);
  });

  it('vuốt chậm, chưa đủ ngưỡng thì trôi về chỗ cũ, drawer vẫn mở', () => {
    vi.useFakeTimers();
    const { dialog, body } = openMenu();

    // 10px mỗi 100ms = 0,1 px/ms, dưới ngưỡng vuốt nhanh.
    swipeX(body, 300, 260, { stepMs: 100 });
    expect(dialog.style.transform).toBe('translate3d(-40px, 0, 0)');
    release(body);

    expect(dialog.open).toBe(true);
    expect(dialog.style.transform).toBe('');
    expect(dialog.style.transition).toContain('transform');
  });

  it('vuốt nhanh một nhát ngắn (chưa tới ngưỡng quãng) cũng đóng', () => {
    vi.useFakeTimers();
    const { dialog, body } = openMenu();

    // 15px mỗi 10ms = 1,5 px/ms.
    swipeX(body, 300, 240, { stepMs: 10 });
    release(body);

    expect(dialog.open).toBe(false);
  });

  it('vuốt sang phải không kéo drawer', () => {
    const { dialog, body } = openMenu();

    swipeX(body, 100, 100 + DISMISS_DISTANCE + 40);
    release(body);

    expect(dialog.open).toBe(true);
    expect(dialog.style.transform).toBe('');
  });

  it('vuốt dọc là cuộn nội dung, đổi sang ngang giữa chừng cũng không thành kéo', () => {
    const { dialog, body } = openMenu();

    fireEvent.touchStart(body, { touches: [{ clientX: 300, clientY: 300 }] });
    fireEvent.touchMove(body, { touches: [{ clientX: 298, clientY: 260 }] });
    fireEvent.touchMove(body, { touches: [{ clientX: 100, clientY: 255 }] });
    release(body);

    expect(dialog.open).toBe(true);
    expect(dialog.style.transform).toBe('');
  });

  it('nút X, phím Esc và bấm nền đều đóng', () => {
    const { dialog } = openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng menu' }));
    expect(dialog.open).toBe(false);

    fireEvent.click(burger());
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(dialog.open).toBe(false);

    fireEvent.click(burger());
    fireEvent.click(dialog);
    expect(dialog.open).toBe(false);
  });

  it('có hoạt ảnh thì trượt hết sang trái rồi mới đóng', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { dialog } = openMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng menu' }));
    expect(dialog.style.transform).toBe('translate3d(-100%, 0, 0)');
    expect(dialog.open).toBe(true);

    act(() => vi.advanceTimersByTime(250));
    expect(dialog.open).toBe(false);
    // Lần mở sau phải hiện từ vị trí gốc.
    expect(dialog.style.transform).toBe('');
  });
});

describe('MobileMenu — khoá cuộn nền', () => {
  it('ghim body khi mở, trả lại nguyên trạng và vị trí cuộn khi đóng', () => {
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
    document.body.style.overflow = 'clip';

    openMenu();
    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.top).toBe('-640px');
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Đóng menu' }));
    expect(document.body.style.position).toBe('');
    expect(document.body.style.top).toBe('');
    expect(document.body.style.overflow).toBe('clip');
    expect(window.scrollTo).toHaveBeenCalledWith(0, 640);

    document.body.style.overflow = '';
  });
});

describe('MobileMenu — nội dung', () => {
  it('giữ nguyên các link lọc như trước', () => {
    openMenu();
    expect(screen.getByRole('link', { name: 'Ca nhạc' })).toHaveAttribute(
      'href',
      '/events?category=nhac-song',
    );
    expect(screen.getByRole('link', { name: 'Đà Nẵng' })).toHaveAttribute(
      'href',
      `/events?city=${encodeURIComponent('Đà Nẵng')}`,
    );
    expect(screen.getByRole('link', { name: 'Tạo sự kiện' })).toHaveAttribute(
      'href',
      'https://organizer.example',
    );
  });

  it(`ít hơn ${CITY_SEARCH_MIN} thành phố thì không có ô tìm`, () => {
    openMenu();
    expect(screen.queryByRole('searchbox', { name: 'Tìm thành phố' })).toBeNull();
  });

  it('tìm thành phố không cần gõ dấu', () => {
    openMenu(MANY_CITIES);
    const search = screen.getByRole('searchbox', { name: 'Tìm thành phố' });
    const cityNav = screen.getByRole('navigation', { name: 'Thành phố' });

    fireEvent.change(search, { target: { value: 'da' } });
    const names = [...cityNav.querySelectorAll('a')].map((a) => a.textContent);
    expect(names).toEqual(['Đà Nẵng', 'Đà Lạt']);

    fireEvent.change(search, { target: { value: 'xyz' } });
    expect(screen.getByText('Không có thành phố nào khớp.')).toBeInTheDocument();
  });

  it('tên thành phố không dấu từ API hiển thị có dấu, link giữ giá trị gốc', () => {
    openMenu(['Da Nang', 'Hà Nội']);
    expect(screen.getByRole('link', { name: 'Đà Nẵng' })).toHaveAttribute(
      'href',
      `/events?city=${encodeURIComponent('Da Nang')}`,
    );
  });
});
