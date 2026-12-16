'use client';

import { SelectMenu } from '@nexaticket/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import { cityLabel } from '@/lib/city-label';
import styles from './site.module.css';

export interface CityPickerProps {
  /** Thành phố có sự kiện đang bán, lấy từ `GET /v1/events` — không gõ tay. */
  cities: string[];
}

/**
 * Chọn thành phố ở header.
 *
 * Đổi thành phố là điều hướng sang `/events?city=…` chứ không lọc tại chỗ: bộ lọc sống trên URL
 * nên chia sẻ được, và người dùng đang ở trang chủ mà chọn thành phố thì thứ họ muốn xem là
 * *danh sách sự kiện ở đó*, không phải trang chủ được lọc.
 *
 * Dùng `SelectMenu` tự vẽ thay cho `<select>` gốc để danh sách theo nền tối và bo góc của header
 * (bàn phím, Esc, bấm ra ngoài đều do `SelectMenu` lo). Khối này chỉ hiện trên desktop — dưới
 * 900px thành phố nằm trong menu hamburger — nên không mất bộ chọn ngón cái của điện thoại.
 */
export function CityPicker({ cities }: CityPickerProps) {
  const router = useRouter();
  // Đọc thẳng từ URL thay vì nhận qua prop: header nằm trong layout, mà layout của App Router
  // không nhận `searchParams`.
  const value = useSearchParams().get('city') ?? 'all';

  const options = [
    { value: 'all', label: 'Toàn quốc' },
    // Chỉ đổi chữ hiển thị ("Da Nang" → "Đà Nẵng"); giá trị đưa lên URL vẫn là chuỗi gốc.
    ...cities.map((city) => ({ value: city, label: cityLabel(city) })),
  ];

  return (
    <SelectMenu
      className={styles.city}
      buttonClassName={styles.cityButton}
      label="Chọn thành phố"
      icon="◎"
      options={options}
      value={value}
      fallbackLabel={cityLabel(value)}
      onChange={(city) => {
        router.push(city === 'all' ? '/events' : `/events?city=${encodeURIComponent(city)}`);
      }}
    />
  );
}
