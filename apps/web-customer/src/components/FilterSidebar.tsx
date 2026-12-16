import Link from 'next/link';
import { PRICE_FILTERS, TIME_FILTERS, type QuickFilterOption } from '@nexaticket/ui';
import { cityLabel } from '@/lib/city-label';
import { FilterPanel } from './FilterPanel';
import styles from './sidebar.module.css';

export interface FilterSidebarProps {
  when: string;
  price: string;
  city: string;
  /** Thành phố có sự kiện đang bán — backend gửi kèm trong chính response danh sách. */
  cities: string[];
  /** Dựng URL mới từ trạng thái hiện tại. Trang danh sách giữ hàm này vì nó biết đủ tham số. */
  linkWith: (patch: Record<string, string | number>) => string;
  /** Có bộ lọc nào đang bật không — quyết định hiện nút "Xoá bộ lọc". */
  filtered: boolean;
}

/**
 * Cột lọc nhanh của trang danh sách.
 *
 * Mọi lựa chọn là `<Link>`, không có `<input>`: bộ lọc sống trên URL nên nó chia sẻ được, mở tab
 * mới được, quay lại được. JavaScript duy nhất là cờ bật/tắt khối trên mobile (`FilterPanel`).
 *
 * Trên màn hẹp cột này nằm phía trên lưới, mặc định thu gọn thành một thanh "Bộ lọc" (badge số
 * bộ lọc đang bật); bấm mới mở ra các nhóm chip — nhét cả ba nhóm vào 360px thì phải cuộn qua
 * chúng mới thấy được sự kiện đầu tiên. Xem `FilterPanel`.
 */
export function FilterSidebar({
  when,
  price,
  city,
  cities,
  linkWith,
  filtered,
}: FilterSidebarProps) {
  const cityOptions: QuickFilterOption[] = [
    { value: 'all', label: 'Toàn quốc' },
    // Chỉ đổi chữ hiển thị ("Da Nang" → "Đà Nẵng"); `value` vẫn là chuỗi gốc để URL lọc đúng.
    ...cities.map((name) => ({ value: name, label: cityLabel(name) })),
  ];
  const activeCount = [when, price, city].filter((value) => value !== 'all').length;

  return (
    <aside className={styles.sidebar} aria-label="Bộ lọc">
      <FilterPanel activeCount={activeCount} clearHref={filtered ? '/events' : undefined}>
        <Group
          title="Thời gian"
          options={TIME_FILTERS}
          active={when}
          // Đổi bộ lọc là về trang đầu — giữ số trang cũ sẽ rơi vào một trang trống.
          hrefFor={(value) => linkWith({ when: value, page: 0 })}
        />
        <Group
          title="Mức giá"
          options={PRICE_FILTERS}
          active={price}
          hrefFor={(value) => linkWith({ price: value, page: 0 })}
        />
        {cities.length > 0 ? (
          <Group
            title="Thành phố"
            options={cityOptions}
            active={city}
            hrefFor={(value) => linkWith({ city: value, page: 0 })}
            columns={2}
          />
        ) : null}
      </FilterPanel>
    </aside>
  );
}

function Group({
  title,
  options,
  active,
  hrefFor,
  columns = 1,
}: {
  title: string;
  options: QuickFilterOption[];
  active: string;
  hrefFor: (value: string) => string;
  /** Danh sách dài thì xếp hai cột cho cột lọc không dài quá lưới kết quả. */
  columns?: 1 | 2;
}) {
  return (
    <section className={styles.group}>
      <h3 className={styles.groupTitle}>{title}</h3>
      <div className={columns === 2 ? styles.optionsGrid : styles.options}>
        {options.map((option) => {
          const selected = option.value === active;
          return (
            <Link
              key={option.value}
              href={hrefFor(option.value)}
              className={selected ? `${styles.option} ${styles.optionActive}` : styles.option}
              // Đây là một tập lựa chọn loại trừ nhau; `aria-current` là thứ trình đọc màn hình
              // dùng để báo "mục đang chọn" cho link.
              aria-current={selected ? 'true' : undefined}
              // Cột đôi trên desktop cắt chữ bằng dấu "…"; di chuột vào vẫn đọc được tên đầy đủ.
              title={columns === 2 ? option.label : undefined}
            >
              {option.label}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
