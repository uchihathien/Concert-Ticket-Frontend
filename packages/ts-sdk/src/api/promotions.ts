import type { ApiClient } from '../http/client';
import type {
  Promotion,
  PromotionCheck,
  PromotionRequest,
  PromotionUsage,
} from '../types/promotions';

const base = (organizationId: string) =>
  `/v1/organizations/${encodeURIComponent(organizationId)}/promotions`;

export async function listPromotions(
  client: ApiClient,
  organizationId: string,
): Promise<Promotion[]> {
  const response = await client.get<Promotion[]>(base(organizationId));
  return response.data;
}

export async function createPromotion(
  client: ApiClient,
  organizationId: string,
  request: PromotionRequest,
  idempotencyKey?: string,
): Promise<Promotion> {
  const response = await client.post<Promotion>(base(organizationId), request, { idempotencyKey });
  return response.data;
}

/** PUT thay toàn bộ điều kiện — màn hình sửa luôn gửi đủ form. */
export async function updatePromotion(
  client: ApiClient,
  organizationId: string,
  promotionId: string,
  request: PromotionRequest,
): Promise<Promotion> {
  const response = await client.put<Promotion>(
    `${base(organizationId)}/${encodeURIComponent(promotionId)}`,
    request,
  );
  return response.data;
}

export async function deletePromotion(
  client: ApiClient,
  organizationId: string,
  promotionId: string,
): Promise<void> {
  await client.delete<null>(`${base(organizationId)}/${encodeURIComponent(promotionId)}`);
}

export async function getPromotionUsage(
  client: ApiClient,
  organizationId: string,
): Promise<PromotionUsage[]> {
  const response = await client.get<PromotionUsage[]>(
    `/v1/organizations/${encodeURIComponent(organizationId)}/stats/orders/promotions`,
  );
  return response.data;
}

/**
 * Thử mã cho một suất. Công khai — không cần đăng nhập.
 *
 * @throws ApiError 422 `PROMOTION_INVALID` kèm lý do tiếng Việt trong `detail`
 */
export async function checkPromotion(
  client: ApiClient,
  eventSessionId: string,
  code: string,
  subtotalVnd: number,
): Promise<PromotionCheck> {
  const query = new URLSearchParams({ code, subtotalVnd: String(subtotalVnd) });
  const response = await client.get<PromotionCheck>(
    `/v1/events/sessions/${encodeURIComponent(eventSessionId)}/promotion-check?${query}`,
  );
  return response.data;
}
