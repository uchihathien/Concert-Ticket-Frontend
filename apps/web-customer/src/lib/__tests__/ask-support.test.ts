import { describe, expect, it } from 'vitest';
import { withEventMention } from '../ask-support';

const ctx = { eventSlug: 'idecaf', eventTitle: 'Nhà Hát Kịch IDECAF: 12 Bà Mụ', source: 'page' as const };

describe('withEventMention', () => {
  it('câu chưa nhắc sự kiện thì gắn tên vào', () => {
    expect(withEventMention('vở này giá bao nhiêu', ctx)).toBe(
      'Về sự kiện "Nhà Hát Kịch IDECAF: 12 Bà Mụ": vở này giá bao nhiêu',
    );
  });

  it('đã nhắc tên (không dấu, khác hoa thường) thì giữ nguyên', () => {
    const typed = 'nha hat kich idecaf: 12 ba mu con ve khong';
    expect(withEventMention(typed, ctx)).toBe(typed);
  });

  it('không có sự kiện thì giữ nguyên', () => {
    expect(withEventMention('hi', null)).toBe('hi');
  });
});
