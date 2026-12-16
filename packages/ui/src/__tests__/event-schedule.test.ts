import { describe, expect, it } from 'vitest';
import { eventScheduleLabel } from '../event-schedule';
import { formatDate } from '../format';

describe('eventScheduleLabel', () => {
  const next = '2026-12-18T10:00:00Z';

  it('một suất sắp tới: chỉ ngày', () => {
    expect(eventScheduleLabel({ nextSessionAt: next, sessionCount: 1 })).toBe(formatDate(next));
  });

  it('nhiều suất: ngày gần nhất kèm "nhiều suất"', () => {
    expect(eventScheduleLabel({ nextSessionAt: next, sessionCount: 5 })).toBe(
      `${formatDate(next)} · nhiều suất`,
    );
  });

  it('mọi suất đã qua: "Đã diễn ra", không phải "Chưa có suất"', () => {
    expect(eventScheduleLabel({ nextSessionAt: null, sessionCount: 1 })).toBe('Đã diễn ra');
  });

  it('chưa có suất nào', () => {
    expect(eventScheduleLabel({ nextSessionAt: null, sessionCount: 0 })).toBe('Chưa có suất');
  });
});
