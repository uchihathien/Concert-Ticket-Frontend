import type { ApiClient } from '../http/client';
import type {
  HoldCreated,
  PlaceHoldRequest,
  PurchaseAllowance,
  SeatMap,
  SeatMapChanges,
} from '../types/inventory';

/** Sơ đồ chỗ kèm ETag, để lần gọi sau kết thúc bằng 304 với body rỗng. */
export interface SeatMapSnapshot {
  data: SeatMap;
  etag: string | null;
}

/**
 * Sơ đồ chỗ của một suất — endpoint bị gọi nhiều nhất hệ thống.
 *
 * Lần đầu (không có `previous`) tải bản đầy đủ `GET /v1/sessions/{id}/seats`. Những lần sau chỉ
 * hỏi `GET /v1/sessions/{id}/seats/changes?since=V` rồi gộp vào bản đang có: suất 5.000 ghế thì
 * bản đầy đủ buộc database đọc 5.000 dòng, còn phần thay đổi chỉ đọc vài chục dòng vừa đổi (theo
 * index). Đọc thẳng database mỗi lần, không qua cache nào, nên ghế vừa bán hay giá vừa sửa đều
 * hiện ngay ở lần hỏi kế tiếp.
 *
 * Không chia sẻ snapshot giữa hai phiên đăng nhập: `purchaseAllowance` là của riêng người xem.
 */
export async function fetchSeatMap(
  client: ApiClient,
  eventSessionId: string,
  previous?: SeatMapSnapshot | null,
): Promise<SeatMapSnapshot> {
  if (previous && previous.data.eventSessionId === eventSessionId) {
    const since = previous.data.availabilityVersion;
    const changes = await client.get<SeatMapChanges>(
      `/v1/sessions/${eventSessionId}/seats/changes?since=${since}`,
    );
    if (!changes.data.resync) {
      return { data: applySeatMapChanges(previous.data, changes.data), etag: null };
    }
  }
  return fetchFullSeatMap(client, eventSessionId);
}

async function fetchFullSeatMap(
  client: ApiClient,
  eventSessionId: string,
): Promise<SeatMapSnapshot> {
  const response = await client.get<SeatMap>(`/v1/sessions/${eventSessionId}/seats`);
  if (response.notModified) {
    // Không gửi If-None-Match mà vẫn 304: cache trung gian trả nhầm. Hỏi lại một lần.
    const retry = await client.get<SeatMap>(`/v1/sessions/${eventSessionId}/seats`);
    return { data: retry.data, etag: retry.etag };
  }
  return { data: response.data, etag: response.etag };
}

/**
 * Gộp phần thay đổi vào bản đang có. Trả object MỚI (react-query so sánh theo tham chiếu); ghế
 * không đổi giữ nguyên tham chiếu cũ để component ghế không vẽ lại vô ích.
 */
export function applySeatMapChanges(base: SeatMap, changes: SeatMapChanges): SeatMap {
  if (changes.seats.length === 0 && changes.standingZones === null) {
    if (
      changes.availabilityVersion === base.availabilityVersion &&
      samePurchaseAllowance(base.purchaseAllowance, changes.purchaseAllowance)
    ) {
      return base;
    }
    return {
      ...base,
      availabilityVersion: changes.availabilityVersion,
      purchaseAllowance: changes.purchaseAllowance,
    };
  }

  const changed = new Map(changes.seats.map((seat) => [seat.id, seat]));
  const seats = base.seats.map((seat) => {
    const next = changed.get(seat.id);
    if (!next) return seat;
    changed.delete(seat.id);
    return next;
  });
  // Ghế chưa có trong bản cũ (không xảy ra với tồn kho hiện nay, nhưng đừng làm rơi nó).
  for (const seat of changed.values()) seats.push(seat);

  return {
    ...base,
    availabilityVersion: changes.availabilityVersion,
    seats,
    standingZones: changes.standingZones ?? base.standingZones,
    purchaseAllowance: changes.purchaseAllowance,
  };
}

function samePurchaseAllowance(a: PurchaseAllowance | null, b: PurchaseAllowance | null): boolean {
  if (a === null || b === null) return a === b;
  return a.limit === b.limit && a.used === b.used && a.remaining === b.remaining;
}

/**
 * Giữ chỗ. `Idempotency-Key` là bắt buộc — starter-idempotency chặn request thiếu khoá trước khi
 * vào controller, và thiếu nó thì bấm hai lần trên mạng chập chờn sẽ giữ hai lần.
 */
export async function placeHold(
  client: ApiClient,
  eventSessionId: string,
  request: PlaceHoldRequest,
  idempotencyKey: string,
): Promise<HoldCreated> {
  const response = await client.post<HoldCreated>(
    `/v1/sessions/${eventSessionId}/holds`,
    {
      seatIds: request.seatIds ?? [],
      seatedZones: request.seatedZones ?? [],
      standing: request.standing ?? [],
    },
    { idempotencyKey },
  );
  return response.data;
}

/** Nhả chỗ. Backend trả 204. Giữ chỗ của người khác cũng trả HOLD_NOT_FOUND, không phải 403. */
export async function releaseHold(client: ApiClient, holdId: string): Promise<void> {
  await client.delete<null>(`/v1/holds/${holdId}`);
}
