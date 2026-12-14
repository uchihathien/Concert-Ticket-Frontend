import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WithTicketLinks } from '../SupportChat';

describe('WithTicketLinks', () => {
  it('nút mua đứng dòng riêng: bỏ gạch nối trước nó và dòng trống sau nó', () => {
    const { container } = render(
      <p>
        <WithTicketLinks
          text={
            'Xem chỗ và mua vé:\n· Làng Sờ Lay — /events/lang-so-lay\n· Vở khác — /events/vo-khac'
          }
        />
      </p>,
    );

    const links = container.querySelectorAll('a');
    expect([...links].map((a) => a.getAttribute('href'))).toEqual([
      '/events/lang-so-lay',
      '/events/vo-khac',
    ]);
    expect(container.textContent).toBe(
      'Xem chỗ và mua vé:\n· Làng Sờ LayChọn chỗ và mua vé· Vở khácChọn chỗ và mua vé',
    );
  });
});
