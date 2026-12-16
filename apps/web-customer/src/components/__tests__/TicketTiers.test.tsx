import type { PublicTier } from '@nexaticket/ts-sdk';
import { formatVnd } from '@nexaticket/ui';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TicketTiers } from '../TicketTiers';

function tier(name: string, priceVnd: number, zoneName = name): PublicTier {
  return { id: `t-${name}`, name, priceVnd, zoneCode: name, zoneName, capacity: 100 };
}

/** Mười hạng vé của một đêm diễn sân vận động, đắt trước rẻ sau. */
const STADIUM: PublicTier[] = [
  tier('Ultimate VIP', 10_500_000, 'Đứng sát sân khấu'),
  tier('Diamond VIP', 9_800_000),
  tier('Gold VIP', 8_500_000),
  tier('Premium', 7_500_000),
  tier('CAT 1', 6_500_000),
  tier('CAT 2', 5_500_000),
  tier('Standing Zone', 4_500_000, 'Đứng cuối sân'),
  tier('CAT 3', 3_500_000),
  tier('CAT 4', 2_000_000),
  tier('CAT 5', 1_000_000),
];

/**
 * `formatVnd` chèn dấu cách không ngắt giữa số và "₫", còn testing-library gộp mọi khoảng trắng
 * thành dấu cách thường trước khi so. Đưa chuỗi mong đợi về cùng dạng đó.
 */
const vnd = (amount: number) => formatVnd(amount).replace(/\s+/g, ' ');

const weightOf = (name: string) =>
  Number(screen.getByText(name).closest('li')!.style.getPropertyValue('--tier-weight'));

describe('TicketTiers', () => {
  it('danh sách ngắn: hiện thẳng mọi hạng vé, không có gì để gập', () => {
    const { container } = render(
      <TicketTiers tiers={[tier('Khu A', 900_000), tier('Khu B', 600_000)]} />,
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(vnd(900_000))).toBeInTheDocument();
    expect(container.querySelector('details')).toBeNull();
  });

  it('danh sách dài: gập được, và dòng tóm tắt nói số hạng vé cùng khoảng giá', () => {
    const { container } = render(<TicketTiers tiers={STADIUM} />);
    const fold = container.querySelector('details')!;
    const summary = fold.querySelector('summary')!;

    expect(fold.open).toBe(true);
    expect(summary).toHaveTextContent('10 hạng vé');
    expect(summary).toHaveTextContent(`${vnd(1_000_000)} – ${vnd(10_500_000)}`);
    // Gập hay mở thì mười hạng vé vẫn nằm trong trang — tìm trong trang vẫn ra.
    expect(fold.querySelectorAll('li')).toHaveLength(10);
  });

  it('danh sách dài: bảng hai cột xếp theo cột biết số dòng mỗi cột (làm tròn lên)', () => {
    const { container, rerender } = render(<TicketTiers tiers={STADIUM} />);
    expect(container.querySelector('ul')!.style.getPropertyValue('--rows')).toBe('5');

    rerender(<TicketTiers tiers={STADIUM.slice(0, 7)} />);
    expect(container.querySelector('ul')!.style.getPropertyValue('--rows')).toBe('4');
  });

  it('`defaultOpen={false}`: danh sách dài bắt đầu ở trạng thái gập', () => {
    const { container } = render(<TicketTiers tiers={STADIUM} defaultOpen={false} />);

    expect(container.querySelector('details')!.open).toBe(false);
  });

  it('mọi hạng cùng một giá thì tóm tắt ghi một con số, không ghi khoảng', () => {
    const flat = STADIUM.map((item) => ({ ...item, priceVnd: 500_000 }));
    const { container } = render(<TicketTiers tiers={flat} />);
    const summary = container.querySelector('summary')!;

    expect(summary).toHaveTextContent(vnd(500_000));
    expect(summary).not.toHaveTextContent('–');
  });

  it('tên khu là dòng chính (khớp sơ đồ); tên hạng vé là dòng phụ, chỉ khi khác tên khu', () => {
    render(<TicketTiers tiers={STADIUM} />);

    expect(screen.getByText('Đứng sát sân khấu')).toHaveClass(/name/);
    expect(screen.getByText('Hạng Ultimate VIP')).toBeInTheDocument();
    // "Premium" có tên khu trùng tên hạng vé: chỉ được xuất hiện một lần.
    expect(screen.getAllByText('Premium')).toHaveLength(1);
  });

  it('vạch mức giá đậm nhất ở hạng đắt nhất, nhạt nhất ở hạng rẻ nhất, cùng giá thì cùng độ đậm', () => {
    render(<TicketTiers tiers={[...STADIUM, tier('CAT 5 góc khuất', 1_000_000)]} />);

    expect(weightOf('Đứng sát sân khấu')).toBe(1);
    expect(weightOf('CAT 5')).toBeCloseTo(0.25, 5);
    expect(weightOf('CAT 5 góc khuất')).toBe(weightOf('CAT 5'));
    expect(weightOf('Premium')).toBeGreaterThan(weightOf('CAT 3'));
  });

  it('không có hạng vé nào thì không in ra gì', () => {
    const { container } = render(<TicketTiers tiers={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('xếp như sơ đồ: đắt trước, cùng giá thì theo tên khu', () => {
    render(
      <TicketTiers
        tiers={[
          tier('FELLOW-D2', 1_200_000, 'Khu C'),
          tier('FRIEND-B1', 1_800_000, 'Khu B'),
          tier('FELLOW-C3', 1_200_000, 'Khu D'),
          tier('FRIEND-B0', 1_800_000, 'Khu A'),
        ]}
      />,
    );

    const names = screen
      .getAllByRole('listitem')
      .map((li) => li.firstChild!.firstChild!.textContent);
    expect(names).toEqual(['Khu A', 'Khu B', 'Khu C', 'Khu D']);
  });
});
