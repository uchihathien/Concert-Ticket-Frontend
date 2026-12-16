import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CategoryDiscovery, type DiscoveryCategory } from '../CategoryDiscovery';

const FIVE: DiscoveryCategory[] = [
  { value: 'nhac-song', label: 'Ca nhạc', count: 33, imageUrl: 'https://img.test/a.jpg' },
  { value: 'san-khau', label: 'Sân khấu & Nghệ thuật', count: 52, imageUrl: null },
  { value: 'the-thao', label: 'Thể thao', count: 5, imageUrl: null },
  { value: 'hoi-thao', label: 'Hội thảo', count: 43, imageUrl: null },
  { value: 'khac', label: 'Khác', count: null, imageUrl: null },
];

function renderSection(categories = FIVE) {
  render(<CategoryDiscovery id="categories-title" categories={categories} />);
  return screen.getByRole('list');
}

describe('CategoryDiscovery', () => {
  it('đầu khối: tiêu đề làm nhãn của section, link "Xem tất cả" giữ nguyên /events', () => {
    renderSection();
    expect(screen.getByRole('region', { name: 'Một thế giới trải nghiệm.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Xem tất cả sự kiện/ })).toHaveAttribute(
      'href',
      '/events',
    );
  });

  it('mỗi thẻ dẫn tới đúng URL lọc thể loại như trước, kèm tên biên tập và số sự kiện', () => {
    renderSection();
    const music = screen.getByRole('link', { name: /Âm nhạc & Concert/ });
    expect(music).toHaveAttribute('href', '/events?category=nhac-song');
    expect(music).toHaveTextContent('Đêm nhạc, liveshow, lễ hội âm nhạc.');
    expect(music).toHaveTextContent('33 sự kiện');

    expect(screen.getByRole('link', { name: /Hội thảo & Workshop/ })).toHaveAttribute(
      'href',
      '/events?category=hoi-thao',
    );
    expect(screen.getByRole('link', { name: /Trải nghiệm khác/ })).toHaveAttribute(
      'href',
      '/events?category=khac',
    );
  });

  it('đếm hỏng thì thẻ vẫn hiện, chỉ đổi con số thành "Xem sự kiện"', () => {
    renderSection();
    expect(screen.getByRole('link', { name: /Trải nghiệm khác/ })).toHaveTextContent('Xem sự kiện');
  });

  it('số thứ tự theo vị trí hiển thị, và lưới biết số thẻ để lấp chỗ trống', () => {
    const list = renderSection(FIVE.slice(0, 4));
    expect(list).toHaveAttribute('data-count', '4');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.dataset.slot)).toEqual(['1', '2', '3', '4']);
    expect(items[3]).toHaveTextContent('04 / Hội thảo');
  });

  it('thể loại chưa có lời biên tập thì dùng nhãn chung', () => {
    renderSection([{ value: 'moi', label: 'Thể loại mới', count: 2, imageUrl: null }]);
    expect(screen.getByRole('link', { name: /Thể loại mới/ })).toHaveAttribute(
      'href',
      '/events?category=moi',
    );
  });
});
