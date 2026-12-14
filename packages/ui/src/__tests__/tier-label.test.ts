import { describe, expect, it } from 'vitest';
import { tierLabel } from '../tier-label';

describe('tierLabel', () => {
  it('thêm "Hạng" cho tên trơn', () => {
    expect(tierLabel('FELLOW-C3')).toBe('Hạng FELLOW-C3');
  });

  it('tên đã mở đầu bằng "Hạng"/"Vé" thì giữ nguyên — không thành "Hạng Hạng VIP"', () => {
    expect(tierLabel('Hạng VIP (Không dành cho trẻ em dưới 8 tuổi)')).toBe(
      'Hạng VIP (Không dành cho trẻ em dưới 8 tuổi)',
    );
    expect(tierLabel('VÉ THƯỜNG')).toBe('VÉ THƯỜNG');
  });
});
