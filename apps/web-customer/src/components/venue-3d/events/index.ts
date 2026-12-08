import type { VenueEvent3D } from '../types';
import { bigbangMyDinh } from './bigbang-my-dinh';

/** Mọi sự kiện có mô hình 3D. Thêm sự kiện mới: viết một tệp cấu hình rồi ghi tên vào đây. */
export const VENUE_EVENTS_3D: VenueEvent3D[] = [bigbangMyDinh];

export function getVenueEvent3D(eventId: string): VenueEvent3D | null {
  return VENUE_EVENTS_3D.find((event) => event.id === eventId) ?? null;
}
