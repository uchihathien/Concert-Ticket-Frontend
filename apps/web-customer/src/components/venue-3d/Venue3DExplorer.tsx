'use client';

import { formatVnd } from '@nexaticket/ui';
import { useState } from 'react';
import { getVenueEvent3D } from './events';
import { categoryOf, describeView } from './geometry';
import { Venue3DViewer } from './Venue3DViewer';
import styles from './venue-3d.module.css';

/**
 * Khung 3D kèm thanh chọn hạng vé, thanh chọn khu và thẻ thông tin — bản tự đứng được.
 *
 * Giữ trạng thái "đang ngồi thử khu nào" ở đây vì trang demo không có màn chọn vé nào để mượn.
 * Khi nhúng vào màn chọn vé thật thì dùng thẳng `Venue3DViewer` và nối `selectedZone` với trạng
 * thái sẵn có của màn đó.
 */
export function Venue3DExplorer({ eventId }: { eventId: string }) {
  const venue = getVenueEvent3D(eventId);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [browsedCategoryId, setBrowsedCategoryId] = useState<string | null>(null);

  if (!venue) {
    return <p className={styles.status}>Sự kiện này chưa có mô hình 3D.</p>;
  }

  const zone = venue.zones.find((candidate) => candidate.id === zoneId) ?? null;
  const category = zone ? categoryOf(venue, zone) : null;
  const activeCategoryId = category?.id ?? browsedCategoryId;
  const siblings = activeCategoryId
    ? venue.zones.filter((candidate) => candidate.categoryId === activeCategoryId)
    : [];
  const view = zone ? describeView(venue, zone) : null;

  function pickCategory(categoryId: string) {
    setBrowsedCategoryId(categoryId);
    // Bấm một hạng vé là vào luôn khu đầu tiên của hạng đó: thanh này là lối tắt, và một lối tắt
    // chỉ mở thêm một danh sách nữa để chọn thì không tắt được bao nhiêu.
    setZoneId(venue?.zones.find((candidate) => candidate.categoryId === categoryId)?.id ?? null);
  }

  function selectZone(next: string | null) {
    setZoneId(next);
    if (next === null) setBrowsedCategoryId(null);
  }

  return (
    <section className={styles.explorer} aria-label="Xem góc nhìn 3D từ vị trí vé">
      <div className={styles.chips} role="group" aria-label="Hạng vé">
        {venue.categories.map((item) => (
          <button
            key={item.id}
            type="button"
            className={styles.chip}
            aria-pressed={item.id === activeCategoryId}
            onClick={() => pickCategory(item.id)}
          >
            <span className={styles.dot} style={{ background: item.color }} aria-hidden="true" />
            {item.name}
            <span className={styles.chipPrice}>{formatVnd(item.priceVnd)}</span>
          </button>
        ))}
      </div>

      {siblings.length > 1 ? (
        <div className={styles.chips} role="group" aria-label="Khu trong hạng vé này">
          {siblings.map((item) => (
            <button
              key={item.id}
              type="button"
              className={styles.chipSmall}
              aria-pressed={item.id === zoneId}
              onClick={() => selectZone(item.id)}
            >
              {item.name}
            </button>
          ))}
        </div>
      ) : null}

      <div className={styles.layout}>
        <Venue3DViewer eventId={eventId} selectedZone={zoneId} onSelectZone={selectZone} />

        <aside className={styles.card} aria-live="polite">
          {zone && view ? (
            <>
              <p className={styles.cardKicker}>
                <span
                  className={styles.dot}
                  style={{ background: category?.color }}
                  aria-hidden="true"
                />
                {category?.name}
                {category ? ` · ${category.kind === 'STANDING' ? 'vé đứng' : 'vé ngồi'}` : ''}
              </p>
              <h2 className={styles.cardTitle}>{zone.name}</h2>
              {category ? <p className={styles.cardPrice}>{formatVnd(category.priceVnd)}</p> : null}

              <dl className={styles.facts}>
                <div>
                  <dt>Tới sân khấu chính</dt>
                  <dd>khoảng {Math.round(view.distanceM)} m</dd>
                </div>
                <div>
                  <dt>Tầm mắt cao</dt>
                  <dd>khoảng {Math.round(view.elevationM)} m</dd>
                </div>
                <div>
                  <dt>Lệch khỏi chính diện</dt>
                  <dd>{Math.round(view.angleDeg)}°</dd>
                </div>
              </dl>

              <p className={styles.cardNote}>{view.summary}</p>
              {(zone.note ?? category?.note) ? (
                <p className={styles.cardNote}>{zone.note ?? category?.note}</p>
              ) : null}
              {view.blockedBy.length > 0 ? (
                <p className={styles.cardWarning}>
                  Đường nhìn thẳng tới sân khấu bị {view.blockedBy.join(', ').toLowerCase()} che một
                  phần.
                </p>
              ) : null}
            </>
          ) : (
            <>
              <h2 className={styles.cardTitle}>Ngồi thử trước khi mua</h2>
              <p className={styles.cardNote}>
                Chọn một hạng vé ở trên, hoặc bấm thẳng vào một khu trên mô hình, để xem sân khấu
                trông thế nào từ chỗ đó.
              </p>
              <ul className={styles.legend}>
                {venue.categories.map((item) => (
                  <li key={item.id}>
                    <span
                      className={styles.dot}
                      style={{ background: item.color }}
                      aria-hidden="true"
                    />
                    <span>{item.name}</span>
                    <span className={styles.legendPrice}>{formatVnd(item.priceVnd)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className={styles.disclaimer}>
            Mô hình dựng theo sơ đồ của ban tổ chức, kích thước là ước lượng — dùng để so sánh các
            khu với nhau, không thay cho sơ đồ chính thức.
          </p>
        </aside>
      </div>
    </section>
  );
}
