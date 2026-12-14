/** Mã khuyến mãi của ban tổ chức — catalog-service `/v1/organizations/{id}/promotions`. */

export type PromotionDiscountType = 'PERCENT' | 'FIXED_AMOUNT';

export interface Promotion {
  id: string;
  code: string;
  name: string;
  description: string | null;
  discountType: PromotionDiscountType;
  /** PERCENT: 1..100. FIXED_AMOUNT: số đồng. */
  discountValue: number;
  /** Trần giảm cho mã phần trăm; null là không trần. */
  maxDiscountVnd: number | null;
  minOrderVnd: number;
  /** null: áp cho mọi sự kiện của tổ chức. */
  eventId: string | null;
  eventTitle: string | null;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  active: boolean;
  createdAt: string;
}

export interface PromotionRequest {
  code: string;
  name: string;
  description?: string | null;
  discountType: PromotionDiscountType;
  discountValue: number;
  maxDiscountVnd?: number | null;
  minOrderVnd?: number | null;
  eventId?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  usageLimit?: number | null;
  perCustomerLimit?: number | null;
  active?: boolean;
}

/** Lượt dùng theo mã — ordering-service `/stats/orders/promotions`, mọi thời điểm. */
export interface PromotionUsage {
  promotionId: string;
  code: string;
  /** Lượt đang bị giữ (chờ thanh toán + đã trả) — đúng con số so với giới hạn. */
  usedCount: number;
  paidOrders: number;
  discountVnd: number;
  revenueVnd: number;
}

/** Kết quả thử mã ở trang thanh toán. Chỉ là xem trước — số giảm thật chốt lúc đặt đơn. */
export interface PromotionCheck {
  code: string;
  discountVnd: number;
}
