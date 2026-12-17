import type { VenueEvent3D } from '../types';
import { banTamQuangHungMasterd } from './ban-tam-quang-hung-masterd';
import { bigbangMyDinh } from './bigbang-my-dinh';
import { demoTheaters } from './demo-theaters';
import { haAnhTuanCircusOfFriends } from './ha-anh-tuan-circus-of-friends';
import { kosmikHanoiHomecoming } from './kosmik-hanoi-homecoming';
import { nhungThanhPhoMoMangSummerTour } from './nhung-thanh-pho-mo-mang-summer-tour';

/** Mọi sự kiện có mô hình 3D. Thêm sự kiện mới: viết một tệp cấu hình rồi ghi tên vào đây. */
export const VENUE_EVENTS_3D: VenueEvent3D[] = [
  bigbangMyDinh,
  haAnhTuanCircusOfFriends,
  banTamQuangHungMasterd,
  kosmikHanoiHomecoming,
  nhungThanhPhoMoMangSummerTour,
  ...demoTheaters,
];

export function getVenueEvent3D(eventId: string): VenueEvent3D | null {
  return VENUE_EVENTS_3D.find((event) => event.id === eventId) ?? null;
}
