'use client';

import {
  ApiError,
  useAdminEvents,
  useCreatePromotion,
  useDeletePromotion,
  usePromotionUsage,
  usePromotions,
  useUpdatePromotion,
  type OrganizationSummary,
  type Promotion,
  type PromotionDiscountType,
  type PromotionRequest,
  type PromotionUsage,
} from '@nexaticket/ts-sdk';
import {
  ADMIN_PAGE_SIZES,
  Badge,
  Button,
  DateTimeField,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Paginator,
  Select,
  Table,
  errorMessage,
  formatDateTime,
  formatNumber,
  formatVnd,
  isoToVnLocal,
  usePagedRows,
  useToast,
  vnLocalToIso,
  type TableColumn,
} from '@nexaticket/ui';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { OrganizationGate } from '@/components/OrganizationGate';

/**
 * A-PROMOTIONS — mã giảm giá của tổ chức.
 *
 * Mã chỉ giảm được vé của chính tổ chức này. Lượt dùng là số đơn đang giữ mã (chờ thanh toán hoặc
 * đã trả); đơn hết hạn hay bị huỷ tự trả lượt.
 */
export default function PromotionsPage() {
  return (
    <OrganizationGate title="Khuyến mãi">
      {(organization) => <PromotionsContent organization={organization} />}
    </OrganizationGate>
  );
}

type Status = { label: string; tone: 'success' | 'neutral' | 'warn' | 'danger' };

function statusOf(promotion: Promotion, usage: PromotionUsage | undefined, now: number): Status {
  if (!promotion.active) return { label: 'Đã tắt', tone: 'neutral' };
  if (promotion.endsAt && Date.parse(promotion.endsAt) <= now)
    return { label: 'Hết hạn', tone: 'danger' };
  if (promotion.startsAt && Date.parse(promotion.startsAt) > now)
    return { label: 'Sắp diễn ra', tone: 'warn' };
  if (promotion.usageLimit !== null && (usage?.usedCount ?? 0) >= promotion.usageLimit) {
    return { label: 'Hết lượt', tone: 'danger' };
  }
  return { label: 'Đang chạy', tone: 'success' };
}

function discountLabel(promotion: Promotion): string {
  if (promotion.discountType === 'PERCENT') {
    const cap =
      promotion.maxDiscountVnd !== null ? ` (tối đa ${formatVnd(promotion.maxDiscountVnd)})` : '';
    return `${promotion.discountValue}%${cap}`;
  }
  return formatVnd(promotion.discountValue);
}

function PromotionsContent({ organization }: { organization: OrganizationSummary }) {
  const toast = useToast();
  const organizationId = organization.id;
  const promotions = usePromotions(organizationId);
  const allPromotions = useMemo(() => promotions.data ?? [], [promotions.data]);
  const { pageRows: promotionRows, paginator } = usePagedRows(allPromotions);
  const usage = usePromotionUsage(organizationId);
  const update = useUpdatePromotion(organizationId);
  const remove = useDeletePromotion(organizationId);

  const [editing, setEditing] = useState<Promotion | 'new' | null>(null);
  const [now] = useState(() => Date.now());

  const usageById = useMemo(
    () => new Map((usage.data ?? []).map((row) => [row.promotionId, row])),
    [usage.data],
  );

  const toggle = (promotion: Promotion) => {
    update.mutate(
      { id: promotion.id, request: { ...toRequest(promotion), active: !promotion.active } },
      { onError: (error) => toast.showError(error instanceof ApiError ? error : null) },
    );
  };

  const destroy = (promotion: Promotion) => {
    const used = usageById.get(promotion.id)?.usedCount ?? 0;
    const warning =
      used > 0
        ? `Mã ${promotion.code} đã được dùng ${used} lần. Xoá thì thống kê theo mã vẫn còn nhưng không sửa lại được — cân nhắc "Tắt" thay vì xoá. Vẫn xoá?`
        : `Xoá mã ${promotion.code}?`;
    if (!window.confirm(warning)) return;
    remove.mutate(promotion.id, {
      onSuccess: () => toast.show({ message: `Đã xoá mã ${promotion.code}`, tone: 'success' }),
      onError: (error) => toast.showError(error instanceof ApiError ? error : null),
    });
  };

  const columns: Array<TableColumn<Promotion>> = [
    {
      key: 'code',
      header: 'Mã',
      cell: (p) => (
        <div className="min-w-0">
          <div className="font-mono font-bold">{p.code}</div>
          <div className="text-[13px] text-muted">{p.name}</div>
        </div>
      ),
    },
    { key: 'discount', header: 'Giảm', cell: (p) => discountLabel(p) },
    {
      key: 'scope',
      header: 'Áp dụng',
      cell: (p) => (
        <div className="text-[13px]">
          <div>{p.eventTitle ?? 'Mọi sự kiện'}</div>
          {p.minOrderVnd > 0 ? (
            <div className="text-muted">Đơn từ {formatVnd(p.minOrderVnd)}</div>
          ) : null}
          <div className="text-muted">
            {p.startsAt ? formatDateTime(p.startsAt) : 'Ngay'} →{' '}
            {p.endsAt ? formatDateTime(p.endsAt) : 'Không hạn'}
          </div>
        </div>
      ),
    },
    {
      key: 'usage',
      header: 'Đã dùng',
      numeric: true,
      cell: (p) => {
        const row = usageById.get(p.id);
        return (
          <div className="text-[13px]">
            <div>
              {formatNumber(row?.usedCount ?? 0)}
              {p.usageLimit !== null ? ` / ${formatNumber(p.usageLimit)}` : ''}
            </div>
            {row && row.paidOrders > 0 ? (
              <div className="text-muted">
                {formatNumber(row.paidOrders)} đơn đã trả · giảm {formatVnd(row.discountVnd)}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Trạng thái',
      cell: (p) => {
        const status = statusOf(p, usageById.get(p.id), now);
        return <Badge tone={status.tone}>{status.label}</Badge>;
      },
    },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      cell: (p) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => toggle(p)}
            disabled={update.isPending}
          >
            {p.active ? 'Tắt' : 'Bật'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setEditing(p)}
            aria-label={`Sửa mã ${p.code}`}
          >
            <Pencil size={14} aria-hidden="true" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => destroy(p)}
            aria-label={`Xoá mã ${p.code}`}
          >
            <Trash2 size={14} aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Khuyến mãi"
        description="Mã giảm giá cho vé của tổ chức. Khách nhập mã ở bước thanh toán; mỗi đơn dùng được một mã."
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus size={18} aria-hidden="true" />
            Tạo mã
          </Button>
        }
      />

      {promotions.isError ? (
        <ErrorState
          error={promotions.error instanceof ApiError ? promotions.error : null}
          correlationId={
            promotions.error instanceof ApiError ? promotions.error.correlationId : null
          }
          onRetry={() => void promotions.refetch()}
        />
      ) : !promotions.isPending && (promotions.data ?? []).length === 0 ? (
        <EmptyState
          title="Chưa có mã khuyến mãi nào"
          description="Tạo mã giảm theo phần trăm hoặc số tiền cố định, giới hạn theo sự kiện, thời gian và số lượt."
          action={<Button onClick={() => setEditing('new')}>Tạo mã đầu tiên</Button>}
        />
      ) : (
        <div>
          <Table
            caption="Mã khuyến mãi"
            columns={columns}
            rows={promotionRows}
            rowKey={(p) => p.id}
            loading={promotions.isPending}
          />
          {allPromotions.length > 0 ? (
            <Paginator {...paginator} noun="mã" pageSizeOptions={ADMIN_PAGE_SIZES} />
          ) : null}
        </div>
      )}

      {editing ? (
        <PromotionDialog
          organizationId={organizationId}
          promotion={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function toRequest(p: Promotion): PromotionRequest {
  return {
    code: p.code,
    name: p.name,
    description: p.description,
    discountType: p.discountType,
    discountValue: p.discountValue,
    maxDiscountVnd: p.maxDiscountVnd,
    minOrderVnd: p.minOrderVnd,
    eventId: p.eventId,
    startsAt: p.startsAt,
    endsAt: p.endsAt,
    usageLimit: p.usageLimit,
    perCustomerLimit: p.perCustomerLimit,
    active: p.active,
  };
}

/**
 * Tạo hoặc sửa một mã.
 *
 * Lỗi 400 của backend mang câu tiếng Việt từ domain ("Giảm theo phần trăm tối đa 100%"…), nên hiện
 * thẳng `detail` dưới form thay vì câu chung "Dữ liệu chưa hợp lệ".
 */
function PromotionDialog({
  organizationId,
  promotion,
  onClose,
}: {
  organizationId: string;
  promotion: Promotion | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const events = useAdminEvents(organizationId);
  const create = useCreatePromotion(organizationId);
  const update = useUpdatePromotion(organizationId);
  const [type, setType] = useState<PromotionDiscountType>(promotion?.discountType ?? 'PERCENT');
  const [startsAt, setStartsAt] = useState(isoToVnLocal(promotion?.startsAt));
  const [endsAt, setEndsAt] = useState(isoToVnLocal(promotion?.endsAt));
  const [failure, setFailure] = useState<string | null>(null);

  const pending = create.isPending || update.isPending;

  const submit = (formData: FormData) => {
    const text = (key: string) => String(formData.get(key) ?? '').trim();
    const number = (key: string) => {
      const raw = text(key).replace(/[.\s,]/g, '');
      return raw === '' ? null : Number(raw);
    };
    const request: PromotionRequest = {
      code: text('code').toUpperCase(),
      name: text('name'),
      description: text('description') || null,
      discountType: type,
      discountValue: number('discountValue') ?? 0,
      maxDiscountVnd: type === 'PERCENT' ? number('maxDiscountVnd') : null,
      minOrderVnd: number('minOrderVnd') ?? 0,
      eventId: text('eventId') || null,
      startsAt: vnLocalToIso(startsAt) ?? null,
      endsAt: vnLocalToIso(endsAt) ?? null,
      usageLimit: number('usageLimit'),
      perCustomerLimit: number('perCustomerLimit'),
      active: promotion?.active ?? true,
    };
    setFailure(null);
    const onError = (error: unknown) => {
      if (error instanceof ApiError && error.status === 400 && error.detail) {
        setFailure(error.detail);
      } else if (error instanceof ApiError) {
        setFailure(errorMessage(error));
      } else {
        toast.showError(null);
      }
    };
    const onSuccess = () => {
      toast.show({
        message: promotion ? 'Đã lưu mã' : `Đã tạo mã ${request.code}`,
        tone: 'success',
      });
      onClose();
    };
    if (promotion) {
      update.mutate({ id: promotion.id, request }, { onSuccess, onError });
    } else {
      create.mutate(request, { onSuccess, onError });
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={promotion ? `Sửa mã ${promotion.code}` : 'Tạo mã khuyến mãi'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="promotion-form" loading={pending}>
            {promotion ? 'Lưu' : 'Tạo mã'}
          </Button>
        </>
      }
    >
      <form
        id="promotion-form"
        onSubmit={(event) => {
          // onSubmit chứ không `action`: React 19 tự xoá trắng form sau `action`, kể cả khi lưu hỏng —
          // người dùng mất hết những gì vừa nhập chỉ vì trùng mã.
          event.preventDefault();
          submit(new FormData(event.currentTarget));
        }}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        <Input
          name="code"
          label="Mã"
          required
          minLength={3}
          maxLength={32}
          pattern="[A-Za-z0-9_\-]{3,32}"
          defaultValue={promotion?.code}
          hint="Chữ không dấu, số, '-' hoặc '_'. Ví dụ: GIAM10"
          className="uppercase"
        />
        <Input
          name="name"
          label="Tên chương trình"
          required
          maxLength={200}
          defaultValue={promotion?.name}
        />
        <Select
          label="Loại giảm"
          value={type}
          onChange={(event) => setType(event.target.value as PromotionDiscountType)}
          options={[
            { value: 'PERCENT', label: 'Theo phần trăm' },
            { value: 'FIXED_AMOUNT', label: 'Số tiền cố định' },
          ]}
        />
        <Input
          name="discountValue"
          type="number"
          label={type === 'PERCENT' ? 'Giảm (%)' : 'Giảm (đ)'}
          required
          min={1}
          max={type === 'PERCENT' ? 100 : undefined}
          defaultValue={promotion?.discountValue}
        />
        {type === 'PERCENT' ? (
          <Input
            name="maxDiscountVnd"
            type="number"
            min={1}
            label="Giảm tối đa (đ)"
            hint="Bỏ trống: không giới hạn"
            defaultValue={promotion?.maxDiscountVnd ?? undefined}
          />
        ) : null}
        <Input
          name="minOrderVnd"
          type="number"
          min={0}
          label="Đơn tối thiểu (đ)"
          defaultValue={promotion?.minOrderVnd ?? 0}
        />
        <Select
          name="eventId"
          label="Sự kiện áp dụng"
          defaultValue={promotion?.eventId ?? ''}
          options={[
            { value: '', label: 'Mọi sự kiện của tổ chức' },
            ...(events.data ?? []).map((event) => ({ value: event.id, label: event.title })),
          ]}
        />
        <DateTimeField
          label="Bắt đầu"
          value={startsAt}
          onChange={setStartsAt}
          hint="Bỏ trống: áp dụng ngay"
          className="sm:col-span-2"
        />
        <DateTimeField
          label="Kết thúc"
          value={endsAt}
          onChange={setEndsAt}
          hint="Bỏ trống: không hết hạn"
          className="sm:col-span-2"
        />
        <Input
          name="usageLimit"
          type="number"
          min={1}
          label="Tổng lượt dùng"
          hint="Bỏ trống: không giới hạn"
          defaultValue={promotion?.usageLimit ?? undefined}
        />
        <Input
          name="perCustomerLimit"
          type="number"
          min={1}
          label="Lượt mỗi khách"
          hint="Bỏ trống: không giới hạn"
          defaultValue={promotion?.perCustomerLimit ?? undefined}
        />
        <Input
          name="description"
          label="Ghi chú nội bộ"
          maxLength={500}
          defaultValue={promotion?.description ?? undefined}
          className="sm:col-span-2"
        />
        {failure ? (
          <p className="m-0 text-[13px] text-danger sm:col-span-2" role="alert">
            {failure}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
