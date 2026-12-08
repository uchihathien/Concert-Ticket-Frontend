import type { Metadata } from 'next';
import { Venue3DExplorer } from '@/components/venue-3d/Venue3DExplorer';
import { getVenueEvent3D } from '@/components/venue-3d/events';
import styles from './venue-3d-page.module.css';

const EVENT_ID = 'bigbang-my-dinh';

export const metadata: Metadata = {
  title: 'Xem góc nhìn 3D từ vị trí vé',
};

/**
 * Trang demo "ngồi thử" 3D — một sự kiện mẫu, không nối với tồn kho.
 *
 * Đứng riêng thay vì nhúng vào màn chọn vé vì sự kiện mẫu này chưa có trong catalog: không có suất
 * diễn nào để giữ chỗ, nên đặt nó cạnh nút "Giữ chỗ và thanh toán" là hứa một thứ không bán được.
 */
export default function Venue3DPage() {
  const venue = getVenueEvent3D(EVENT_ID);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>Xem góc nhìn 3D từ vị trí vé</p>
        <h1 className={styles.title}>{venue?.title}</h1>
        <p className={styles.meta}>
          {venue?.subtitle} · {venue?.venueName}
        </p>
      </header>

      <Venue3DExplorer eventId={EVENT_ID} />
    </main>
  );
}
