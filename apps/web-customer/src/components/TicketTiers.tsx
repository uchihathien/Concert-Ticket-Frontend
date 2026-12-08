import type { PublicTier } from '@nexaticket/ts-sdk';
import { formatVnd } from '@nexaticket/ui';
import type { CSSProperties } from 'react';
import styles from './ticket-tiers.module.css';

/** Từ ngần này hạng vé trở lên thì danh sách chia cột và gập lại được. */
const COMPACT_FROM = 5;

export interface TicketTiersProps {
  /** Hạng vé của MỘT suất diễn, theo thứ tự ban tổ chức đã xếp. */
  tiers: PublicTier[];
  /**
   * Danh sách dài có mở sẵn không. Trang sự kiện mở suất đầu và gập các suất sau: hai suất của
   * cùng một sự kiện gần như luôn cùng bảng giá, và in nó hai lần là nhân đôi chiều cao trang để
   * nói lại đúng một điều. Không có tác dụng với danh sách ngắn — nó luôn hiện.
   */
  defaultOpen?: boolean;
}

/**
 * Bảng hạng vé của một suất diễn.
 *
 * <h3>Hai bố cục, chọn theo số hạng vé</h3>
 *
 * Đến bốn hạng: bảng "tên | khu | giá" một cột. Ít dòng thì bảng là thứ dễ so giá nhất, vì cột giá
 * thẳng hàng từ trên xuống.
 *
 * Từ năm hạng: lưới thẻ tự chia cột, bọc trong `<details>`. Một sân vận động bán mười hạng vé, và
 * mười dòng bảng nhân với số suất là một bức tường chữ đẩy sơ đồ chỗ ra khỏi màn hình. Lưới giữ
 * mười hạng trong ba bốn hàng; dòng tóm tắt (số hạng và khoảng giá) vẫn trả lời được câu "rẻ nhất
 * và đắt nhất là bao nhiêu" khi danh sách đang gập.
 *
 * <h3>`<details>` chứ không phải state</h3>
 *
 * Mở/đóng là việc trình duyệt tự làm được: có sẵn bàn phím, có sẵn ngữ nghĩa cho trình đọc màn
 * hình, tìm trong trang (Ctrl+F) tự mở ra. Dùng state thì thành phần này phải là client component
 * và trang sự kiện — đang render trọn ở server — phải gửi thêm JavaScript chỉ để gập một danh sách.
 *
 * <h3>Vạch màu theo mức giá</h3>
 *
 * Vạch ở mép trái đậm dần theo giá, để mắt chia được "nhóm đắt" với "nhóm rẻ" trước khi đọc số.
 * Không gắn nhãn "vé đứng / vé ngồi": API công khai không trả loại vé của hạng vé, và đoán từ tên
 * là in ra một điều hệ thống không biết chắc.
 */
export function TicketTiers({ tiers, defaultOpen = true }: TicketTiersProps) {
  if (tiers.length === 0) return null;

  const compact = tiers.length >= COMPACT_FROM;

  // Xếp hạng theo MỨC giá chứ không theo vị trí: hai hạng cùng giá phải cùng độ đậm.
  const levels = [...new Set(tiers.map((tier) => tier.priceVnd))].sort((a, b) => b - a);
  const weightOf = (priceVnd: number) =>
    levels.length < 2 ? 1 : 1 - (levels.indexOf(priceVnd) / (levels.length - 1)) * 0.75;

  const list = (
    <ul className={compact ? styles.grid : styles.rows}>
      {tiers.map((tier) => (
        <li
          key={tier.id}
          className={styles.tier}
          style={{ '--tier-weight': weightOf(tier.priceVnd) } as CSSProperties}
        >
          <span className={styles.text}>
            <span className={styles.name}>{tier.name}</span>
            {/* Nhiều sự kiện đặt tên hạng vé đúng bằng tên khu ("Khu chính" · "Khu chính"): khi đó
                dòng phụ chỉ lặp lại dòng chính. Chỉ hiện khi nó thêm được thông tin. */}
            {tier.zoneName && tier.zoneName !== tier.name ? (
              <span className={styles.zone}>{tier.zoneName}</span>
            ) : null}
          </span>
          <span className={styles.price}>{formatVnd(tier.priceVnd)}</span>
        </li>
      ))}
    </ul>
  );

  if (!compact) return list;

  const cheapest = levels[levels.length - 1]!;
  const dearest = levels[0]!;

  return (
    <details className={styles.fold} open={defaultOpen}>
      <summary className={styles.summary}>
        {/* Bọc chung để trên màn hẹp khoảng giá xuống dòng NGUYÊN KHỐI dưới số hạng vé, còn mũi
            tên vẫn đứng yên ở mép phải thay vì bị đẩy xuống dòng hai. */}
        <span className={styles.summaryText}>
          <span className={styles.summaryCount}>{tiers.length} hạng vé</span>
          <span className={styles.summaryRange}>
            {cheapest === dearest
              ? formatVnd(cheapest)
              : `${formatVnd(cheapest)} – ${formatVnd(dearest)}`}
          </span>
        </span>
        <span className={styles.chevron} aria-hidden="true" />
      </summary>
      {list}
    </details>
  );
}
