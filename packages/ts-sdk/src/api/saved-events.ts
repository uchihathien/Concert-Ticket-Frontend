import type { ApiClient } from '../http/client';

/**
 * Sự kiện đã lưu của người đang đăng nhập (`/v1/me/saved-events`, identity-service).
 *
 * Mọi hàm trả **danh sách slug mới nhất trước** sau thao tác — client thay luôn bản trên máy bằng
 * nó. PUT/DELETE idempotent nên gửi lại khi mạng chập chờn là an toàn.
 */
interface SavedEventsResponse {
  slugs: string[];
}

const BASE = '/v1/me/saved-events';
const path = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;

export async function listSavedEvents(client: ApiClient): Promise<string[]> {
  return (await client.get<SavedEventsResponse>(BASE)).data.slugs;
}

export async function saveEvent(client: ApiClient, slug: string): Promise<string[]> {
  return (await client.put<SavedEventsResponse>(path(slug))).data.slugs;
}

export async function unsaveEvent(client: ApiClient, slug: string): Promise<string[]> {
  return (await client.delete<SavedEventsResponse>(path(slug))).data.slugs;
}

/** Gộp danh sách trên máy lên server — chỉ thêm, không xoá thứ đã lưu ở thiết bị khác. */
export async function mergeSavedEvents(client: ApiClient, slugs: string[]): Promise<string[]> {
  return (await client.post<SavedEventsResponse>(`${BASE}/merge`, { slugs })).data.slugs;
}
