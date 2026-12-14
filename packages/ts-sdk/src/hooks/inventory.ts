'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { realtimeUrlFromApi, subscribeSeatAvailability } from '../realtime/seat-availability';
import { fetchSeatMap, placeHold, releaseHold, type SeatMapSnapshot } from '../api/inventory';
import { queryKeys, staleTime } from '../query/keys';
import { useApiClient } from '../query/provider';
import type { HoldCreated, PlaceHoldRequest } from '../types/inventory';

export interface UseSeatMapOptions {
  enabled?: boolean;
  /**
   * Gốc WebSocket của realtime-gateway. Bỏ trống: suy ra từ gốc API (cùng máy, cổng 8100).
   * Chuỗi rỗng: tắt realtime, chỉ poll.
   */
  realtimeUrl?: string;
}

/** Nhịp poll dự phòng khi KHÔNG nối được realtime — cùng nhịp app mobile đang dùng. */
export const SEAT_MAP_POLL_MS = 5_000;
/** Khi đã nối realtime vẫn hỏi lại thưa thớt, phòng lỡ một message lúc mạng chập chờn. */
export const SEAT_MAP_SAFETY_POLL_MS = 30_000;

/**
 * Sơ đồ chỗ của một suất diễn.
 *
 * `staleTime: 0` là cố ý: tồn kho ghế cũ vài giây là bán trùng. Nguồn cập nhật chính là delta
 * WebSocket; `GET` dùng để khởi tạo và để đồng bộ lại khi lệch version.
 *
 * Snapshot giữ kèm ETag, nên lần refetch sau phần lớn kết thúc bằng 304 body rỗng thay vì kéo lại
 * 400KB. ETag phía backend phụ thuộc cả người xem (hạn mức mua riêng từng khách), nên cache này
 * không được chia sẻ giữa hai phiên đăng nhập — đổi người dùng phải xoá cache.
 */
export function useSeatMap(
  eventSessionId: string | null | undefined,
  options: UseSeatMapOptions = {},
) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const queryKey = queryKeys.inventory.seatMap(eventSessionId ?? '');
  const enabled = Boolean(eventSessionId) && options.enabled !== false;
  const realtimeUrl = options.realtimeUrl ?? realtimeUrlFromApi(client.baseUrl);
  const [live, setLive] = useState(false);

  // Người khác giữ/mua ghế → realtime-gateway báo version mới → tải lại (thường là 304).
  useEffect(() => {
    if (!enabled || !realtimeUrl || !eventSessionId) return;
    return subscribeSeatAvailability({
      baseUrl: realtimeUrl,
      eventSessionId,
      onChange: () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.seatMap(eventSessionId) });
      },
      onStatus: setLive,
    });
  }, [enabled, realtimeUrl, eventSessionId, queryClient]);

  return useQuery({
    queryKey,
    queryFn: () => {
      const previous = queryClient.getQueryData<SeatMapSnapshot>(queryKey) ?? null;
      return fetchSeatMap(client, eventSessionId as string, previous);
    },
    enabled,
    staleTime: staleTime.SEAT_MAP,
    // Trước đây web chỉ tải sơ đồ lúc mở trang: khách nhìn số chỗ cũ tới khi tự tải lại, trong
    // khi app mobile đã poll 5 giây. Giờ cả hai cùng nguồn đẩy + cùng nhịp dự phòng.
    refetchInterval: live ? SEAT_MAP_SAFETY_POLL_MS : SEAT_MAP_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

export interface PlaceHoldInput extends PlaceHoldRequest {
  /**
   * Sinh khi người dùng bấm nút, dùng lại nguyên vẹn ở mọi lần thử lại của cùng lựa chọn đó.
   * Xem `useIdempotencyKey`.
   */
  idempotencyKey: string;
}

/**
 * Giữ chỗ.
 *
 * Sau khi giữ xong phải làm mới sơ đồ: `availabilityVersion` trong response đã nhảy, và những ghế
 * vừa giữ giờ mang trạng thái `HELD`. Không invalidate thì khách bấm tiếp vào ghế mình vừa giữ.
 */
export function usePlaceHold(eventSessionId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation<HoldCreated, Error, PlaceHoldInput>({
    mutationFn: ({ idempotencyKey, ...request }) =>
      placeHold(client, eventSessionId, request, idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.inventory.seatMap(eventSessionId),
      });
    },
  });
}

export function useReleaseHold(eventSessionId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (holdId: string) => releaseHold(client, holdId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.inventory.seatMap(eventSessionId),
      });
    },
  });
}
