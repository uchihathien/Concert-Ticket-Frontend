'use client';

import {
  ApiError,
  useAdminEvent,
  useCreateSession,
  useCreateTicketType,
  useCreateZone,
  useDeleteSession,
  useDeleteTicketType,
  usePublishEvent,
  useUpdateEvent,
  useUpdateSession,
  useUpdateTicketType,
  type AdminEventDetail,
  type AdminSession,
  type AdminTicketType,
  type AdminVenue,
  type AdminZone,
  type OrganizationSummary,
} from '@nexaticket/ts-sdk';
import {
  DateTimeField,
  Badge,
  Button,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Panel,
  RowActions,
  Section,
  Select,
  Skeleton,
  Table,
  formatDateTime,
  formatNumber,
  formatVnd,
  isoToVnLocal,
  publishBlockerLabel,
  useToast,
  vnLocalToIso,
} from '@nexaticket/ui';
import { ArrowLeft, CalendarPlus, Eye, EyeOff, Layers, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BulkPriceDialog } from '@/components/BulkPriceDialog';
import { EventLifecyclePanel } from '@/components/EventLifecyclePanel';
import { OrganizationGate } from '@/components/OrganizationGate';
import { PosterUploader } from '@/components/PosterUploader';
import { SeatMapImagePanel } from '@/components/SeatMapImagePanel';
import { canTogglePublish, eventStatusLabel, eventStatusTone } from '@/lib/event-status';

/**
 * A-EVENT — suất diễn và giá vé của một sự kiện.
 *
 * Đây là chỗ duy nhất đặt được giá: giá không nằm trên ghế mà nằm trên **hạng vé** = (một suất
 * diễn) × (một khu của địa điểm). Ràng buộc `uq_type_zone` của catalog bảo đảm mỗi khu chỉ có đúng
 * một giá trong một suất, nên form ở đây cũng chỉ mời chọn những khu chưa khai giá — để người dùng
 * chọn một khu đã có giá rồi nhận 409 là bắt họ đoán luật của database.
 *
 * <b>Sự kiện đang bán thì không sửa được.</b> Tồn kho ở inventory-service chỉ dựng một lần lúc
 * publish; đổi giá khi đang bán làm khách thấy một giá còn kết toán ra giá khác. Backend chặn bằng
 * `INVALID_EVENT_STATE`; ở đây các nút mờ đi kèm một câu nói rõ phải gỡ bán trước.
 */
export default function EventDetailPage() {
  const params = useParams<{ eventId: string }>();

  return (
    <OrganizationGate title="Sự kiện">
      {(organization) => (
        <EventDetailContent organization={organization} eventId={params.eventId} />
      )}
    </OrganizationGate>
  );
}

function EventDetailContent({
  organization,
  eventId,
}: {
  organization: OrganizationSummary;
  eventId: string;
}) {
  const toast = useToast();
  const organizationId = organization.id;

  const query = useAdminEvent(organizationId, eventId);
  const publish = usePublishEvent(organizationId);
  const updateEvent = useUpdateEvent(organizationId, eventId);
  const deleteSession = useDeleteSession(organizationId, eventId);
  const deleteTicketType = useDeleteTicketType(organizationId, eventId);

  const [sessionForm, setSessionForm] = useState<AdminSession | 'new' | null>(null);
  const [priceForm, setPriceForm] = useState<{
    session: AdminSession;
    ticketType: AdminTicketType | null;
  } | null>(null);
  const [bulkSession, setBulkSession] = useState<AdminSession | null>(null);
  const [confirm, setConfirm] = useState<{
    title: string;
    body: string;
    run: () => void;
  } | null>(null);

  if (query.isPending) {
    return (
      <>
        <PageHeader title="Sự kiện" />
        <Panel>
          <Skeleton lines={4} />
        </Panel>
      </>
    );
  }

  if (query.isError || !query.data) {
    return (
      <>
        <PageHeader title="Sự kiện" />
        <ErrorState
          error={query.error instanceof ApiError ? query.error : null}
          correlationId={query.error instanceof ApiError ? query.error.correlationId : null}
          onRetry={() => void query.refetch()}
        />
      </>
    );
  }

  const event = query.data;
  const published = event.status === 'PUBLISHED';
  const onError = (error: unknown) => toast.showError(error instanceof ApiError ? error : null);

  return (
    <>
      <PageHeader
        title={event.title}
        description={`${event.venue.name} · ${event.venue.city} · ${formatNumber(event.sessions.length)} suất diễn`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/?org=${organizationId}`}>
              <Button variant="secondary">
                <ArrowLeft size={16} aria-hidden="true" />
                Danh sách sự kiện
              </Button>
            </Link>
            <Button variant="secondary" disabled={published} onClick={() => setSessionForm('new')}>
              <CalendarPlus size={16} aria-hidden="true" />
              Thêm suất diễn
            </Button>
            {canTogglePublish(event.status) ? (
              <Button
                loading={publish.isPending}
                onClick={() =>
                  publish.mutate({ eventId: event.id, publish: !published }, { onError })
                }
              >
                {published ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
                {published ? 'Gỡ bán' : 'Xuất bản'}
              </Button>
            ) : null}
          </div>
        }
      />

      <Panel>
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={eventStatusTone(event.status)}>{eventStatusLabel(event.status)}</Badge>
          <span className="text-muted">
            {event.status === 'CANCELLED'
              ? 'Sự kiện đã huỷ — đây là trạng thái cuối, không xuất bản lại được.'
              : published
                ? 'Đang bán. Gỡ bán trước khi sửa suất diễn hoặc giá vé — đổi giá lúc đang bán thì khách thấy một giá, kết toán ra giá khác.'
                : event.blockers.length === 0
                  ? 'Đủ điều kiện xuất bản.'
                  : 'Còn vướng mắc, chưa xuất bản được:'}
          </span>
        </div>

        {!published && event.status !== 'CANCELLED' && event.blockers.length > 0 ? (
          <ul className="m-0 mt-3 list-disc ps-5 text-muted">
            {event.blockers.map((blocker) => (
              <li key={blocker}>{publishBlockerLabel(blocker)}</li>
            ))}
          </ul>
        ) : null}
      </Panel>

      {/*
        Ảnh bìa sửa được cả khi đang bán, khác hẳn suất diễn và giá vé.

        Lý do: đổi ảnh không đụng gì tới tồn kho hay số tiền khách đã trả. Khoá nó lại theo cùng
        luật với giá vé là bắt ban tổ chức gỡ cả sự kiện xuống chỉ để thay một tấm ảnh mờ.
      */}
      <Section
        title="Ảnh bìa"
        description="Hiện trên thẻ sự kiện ở trang khách. Chưa có thì hệ thống dùng một dải màu riêng cho sự kiện này."
      >
        <PosterUploader
          organizationId={organizationId}
          posterUrl={event.posterUrl}
          coverSeed={event.slug}
          onSave={async (posterUrl) => {
            // Chuỗi rỗng = xoá ảnh. Backend phân biệt nó với `null` ("không đổi gì"), nên đừng
            // chuẩn hoá về undefined ở đây.
            await updateEvent.mutateAsync({ posterUrl });
          }}
        />
      </Section>

      {/*
        Sơ đồ chỗ cũng sửa được khi đang bán, cùng lý do với ảnh bìa: nó không đụng tới tồn kho
        hay số tiền đã thu.
      */}
      <Section
        title="Sơ đồ khu vực ghế"
        description="Hiện ở bước chọn vé. Chưa có thì hệ thống tự vẽ sơ đồ từ hình học của địa điểm."
      >
        <SeatMapImagePanel
          organizationId={organizationId}
          eventId={event.id}
          venueId={event.venue.id}
          venueName={event.venue.name}
          eventSlug={event.slug}
        />
      </Section>

      <div className="mt-4 grid gap-4">
        {event.sessions.map((session) => (
          <SessionPanel
            key={session.id}
            event={event}
            session={session}
            editable={!published}
            onAddPrice={() => setPriceForm({ session, ticketType: null })}
            onBulkPrice={() => setBulkSession(session)}
            onEditPrice={(ticketType) => setPriceForm({ session, ticketType })}
            onEditSession={() => setSessionForm(session)}
            onDeleteSession={() =>
              setConfirm({
                title: 'Xoá suất diễn',
                body: `Xoá suất ${formatDateTime(session.startsAt)}? Toàn bộ hạng vé và giá của suất này mất theo.`,
                run: () => deleteSession.mutate({ sessionId: session.id }, { onError }),
              })
            }
            onDeletePrice={(ticketType) =>
              setConfirm({
                title: 'Xoá hạng vé',
                body: `Xoá "${ticketType.name}" (${formatVnd(ticketType.priceVnd)})? Khu ${ticketType.zoneCode} sẽ không bán được ở suất này cho tới khi khai giá lại.`,
                run: () =>
                  deleteTicketType.mutate(
                    { sessionId: session.id, ticketTypeId: ticketType.id },
                    { onError },
                  ),
              })
            }
          />
        ))}

        {event.sessions.length === 0 ? (
          <Panel>
            <h2 className="m-0 mb-1 text-lg font-bold">Chưa có suất diễn nào</h2>
            <p className="m-0 text-muted">
              Giá vé khai theo từng suất diễn, nên phải có suất trước rồi mới đặt giá cho từng khu.
            </p>
          </Panel>
        ) : null}
      </div>

      <EventLifecyclePanel organizationId={organizationId} event={event} />

      {sessionForm ? (
        <SessionDialog
          organizationId={organizationId}
          eventId={event.id}
          session={sessionForm === 'new' ? null : sessionForm}
          onClose={() => setSessionForm(null)}
        />
      ) : null}

      {priceForm ? (
        <TicketTypeDialog
          organizationId={organizationId}
          eventId={event.id}
          session={priceForm.session}
          ticketType={priceForm.ticketType}
          zones={unpricedZones(event, priceForm.session)}
          venue={event.venue}
          onClose={() => setPriceForm(null)}
        />
      ) : null}

      {bulkSession ? (
        <BulkPriceDialog
          organizationId={organizationId}
          eventId={event.id}
          session={bulkSession}
          zones={unpricedZones(event, bulkSession)}
          onClose={() => setBulkSession(null)}
          onDone={(priced) => {
            if (priced > 0) {
              toast.show({
                tone: 'success',
                message: `Đã khai giá cho ${formatNumber(priced)} khu.`,
              });
            }
          }}
        />
      ) : null}

      {confirm ? (
        <Modal
          open
          onClose={() => setConfirm(null)}
          title={confirm.title}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                Huỷ
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  confirm.run();
                  setConfirm(null);
                }}
              >
                Xoá
              </Button>
            </>
          }
        >
          <p className="m-0">{confirm.body}</p>
        </Modal>
      ) : null}
    </>
  );
}

/** Một suất diễn với bảng giá của nó. */
function SessionPanel({
  event,
  session,
  editable,
  onAddPrice,
  onBulkPrice,
  onEditPrice,
  onDeletePrice,
  onEditSession,
  onDeleteSession,
}: {
  event: AdminEventDetail;
  session: AdminSession;
  editable: boolean;
  onAddPrice: () => void;
  onBulkPrice: () => void;
  onEditPrice: (ticketType: AdminTicketType) => void;
  onDeletePrice: (ticketType: AdminTicketType) => void;
  onEditSession: () => void;
  onDeleteSession: () => void;
}) {
  const missing = unpricedZones(event, session);
  // Địa điểm chưa có khu nào thì không có gì để khai giá — lỗi hay gặp nhất khi tạo địa điểm mới
  // chỉ kèm ảnh sơ đồ. Ảnh không tạo ra khu; khu phải thêm ở trang Địa điểm.
  const noZones = event.venue.zones.length === 0;

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 mb-1 text-lg font-bold">
            {formatDateTime(session.startsAt)}
            {session.endsAt ? ` → ${formatDateTime(session.endsAt)}` : ''}
          </h2>
          <p className="m-0 text-muted">
            Mở bán {session.salesOpenAt ? formatDateTime(session.salesOpenAt) : '—'} · đóng bán{' '}
            {session.salesCloseAt ? formatDateTime(session.salesCloseAt) : '—'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={!editable}
            onClick={onAddPrice}
          >
            Thêm hạng vé
          </Button>
          {/*
            Chỉ hiện khi còn nhiều khu chưa khai giá. Một suất còn hai khu thì hộp thoại hàng loạt
            là đường vòng; một suất còn 91 khu thì đường một-khu-một-lần không đi nổi.
          */}
          {missing.length > 2 ? (
            <Button variant="secondary" disabled={!editable} onClick={onBulkPrice}>
              <Layers size={16} aria-hidden="true" />
              Khai giá hàng loạt ({formatNumber(missing.length)} khu)
            </Button>
          ) : null}
          <Button variant="secondary" disabled={!editable} onClick={onEditSession}>
            Sửa suất
          </Button>
          <Button variant="secondary" disabled={!editable} onClick={onDeleteSession}>
            Xoá suất
          </Button>
        </div>
      </div>

      <Table<AdminTicketType>
        caption={`Hạng vé của suất ${formatDateTime(session.startsAt)}`}
        rows={session.ticketTypes}
        rowKey={(row) => row.id}
        emptyTitle={noZones ? 'Địa điểm chưa có khu nào' : 'Chưa khai giá cho khu nào'}
        emptyDescription={
          noZones ? (
            <>
              Mỗi hạng vé là giá của một khu. Ảnh sơ đồ chỉ để khách xem, không tự tạo khu. Bấm “Thêm
              hạng vé” để tạo khu (khu ngồi: số hàng × ghế; khu đứng: sức chứa) và đặt giá luôn.
            </>
          ) : (
            'Suất này chưa bán được vé nào. Thêm hạng vé để đặt giá cho từng khu của địa điểm.'
          )
        }
        columns={[
          {
            key: 'zone',
            header: 'Khu',
            cell: (row) => `${row.zoneCode} · ${row.zoneName}`,
          },
          { key: 'name', header: 'Hạng vé', cell: (row) => row.name },
          {
            key: 'price',
            header: 'Giá vé',
            numeric: true,
            cell: (row) => formatVnd(row.priceVnd),
          },
          {
            key: 'capacity',
            header: 'Số chỗ',
            numeric: true,
            cell: (row) => formatNumber(row.capacity),
          },
          {
            key: 'action',
            header: '',
            cell: (row) => (
              <RowActions>
                <Button variant="secondary" disabled={!editable} onClick={() => onEditPrice(row)}>
                  <Pencil size={16} aria-hidden="true" />
                  Sửa giá
                </Button>
                <Button
                  variant="danger-soft"
                  disabled={!editable}
                  onClick={() => onDeletePrice(row)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Xoá
                </Button>
              </RowActions>
            ),
          },
        ]}
      />

      {session.ticketTypes.length > 0 ? (
        // Khu chưa có giá là khu không bán được vé nào, và bảng trên không cho thấy điều đó — nó
        // chỉ liệt kê những khu ĐÃ khai giá. Khi không còn khu nào thì vẫn phải nói ra, nếu không
        // nút "Thêm hạng vé" mờ đi mà không ai biết vì sao.
        <p className="m-0 mt-3 text-muted">
          {missing.length === 0 ? (
            <>
              Mọi khu của địa điểm đều đã có giá ở suất này — mỗi khu chỉ có một hạng vé mỗi suất.
              Bấm “Thêm hạng vé” để tạo khu mới kèm giá ngay tại đây.
            </>
          ) : ( // Liệt kê hết 91 tên khu cho ra một đoạn văn 1.800 ký tự mà không ai đọc. Nêu vài cái
              // đầu để nhận ra dãy nào còn thiếu, còn con số mới là thứ cần biết.
              `Chưa có giá ${formatNumber(missing.length)} khu: ${missing
                .slice(0, 6)
                .map((zone) => `${zone.zoneCode} · ${zone.name}`)
                .join(
                  ', ',
                )}${missing.length > 6 ? `, và ${formatNumber(missing.length - 6)} khu nữa` : ''}.`
          )}
        </p>
      ) : null}
    </Panel>
  );
}

/**
 * Thêm hoặc sửa một suất diễn.
 *
 * Component riêng vì hook mutation cần biết đang tạo hay đang sửa, mà hook thì không gọi có điều
 * kiện được — hộp thoại chỉ tồn tại khi câu trả lời đã rõ.
 */
function SessionDialog({
  organizationId,
  eventId,
  session,
  onClose,
}: {
  organizationId: string;
  eventId: string;
  session: AdminSession | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const create = useCreateSession(organizationId, eventId);
  const update = useUpdateSession(organizationId, eventId);
  const pending = create.isPending || update.isPending;

  const submit = (formData: FormData) => {
    const startsAt = vnLocalToIso(String(formData.get('startsAt') ?? ''));
    const salesOpenAt = vnLocalToIso(String(formData.get('salesOpenAt') ?? ''));
    const salesCloseAt = vnLocalToIso(String(formData.get('salesCloseAt') ?? ''));
    // Ô nhập đã `required`; kiểm lại chỉ để TypeScript biết ba mốc này chắc chắn có.
    if (!startsAt || !salesOpenAt || !salesCloseAt) return;

    const limits = {
      maxSeatedPerHold: optionalNumber(formData.get('maxSeatedPerHold')),
      maxStandingPerHold: optionalNumber(formData.get('maxStandingPerHold')),
      maxUnitsPerHold: optionalNumber(formData.get('maxUnitsPerHold')),
      maxTicketsPerCustomer: optionalNumber(formData.get('maxTicketsPerCustomer')),
    };

    const request = {
      startsAt,
      endsAt: vnLocalToIso(String(formData.get('endsAt') ?? '')),
      salesOpenAt,
      salesCloseAt,
      ...limits,
    };

    const options = {
      onSuccess: onClose,
      onError: (error: unknown) => toast.showError(error instanceof ApiError ? error : null),
    };

    if (session) update.mutate({ sessionId: session.id, ...request }, options);
    else create.mutate(request, options);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={session ? 'Sửa suất diễn' : 'Thêm suất diễn'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="session-form" loading={pending}>
            Lưu
          </Button>
        </>
      }
    >
      <form id="session-form" action={submit} className="grid grid-cols-1 gap-4">
        <DateTimeField
          name="startsAt"
          label="Bắt đầu"
          required
          defaultValue={isoToVnLocal(session?.startsAt)}
          hint="Giờ Việt Nam."
        />
        <DateTimeField name="endsAt" label="Kết thúc" defaultValue={isoToVnLocal(session?.endsAt)} />
        <DateTimeField
          name="salesOpenAt"
          label="Mở bán"
          required
          defaultValue={isoToVnLocal(session?.salesOpenAt)}
        />
        <DateTimeField
          name="salesCloseAt"
          label="Đóng bán"
          required
          defaultValue={isoToVnLocal(session?.salesCloseAt)}
        />
        <Input
          name="maxSeatedPerHold"
          type="number"
          min={1}
          label="Tối đa ghế ngồi mỗi lần giữ"
          defaultValue={session?.maxSeatedPerHold ?? ''}
          // Trần bỏ trống KHÔNG phải "giữ nguyên": backend ghi đè bằng đúng thứ form gửi lên, và
          // trống nghĩa là quay về mặc định nền tảng.
          hint="Bỏ trống là theo mặc định nền tảng."
        />
        <Input
          name="maxStandingPerHold"
          type="number"
          min={1}
          label="Tối đa vé đứng mỗi lần giữ"
          defaultValue={session?.maxStandingPerHold ?? ''}
        />
        <Input
          name="maxUnitsPerHold"
          type="number"
          min={1}
          label="Tối đa vé mỗi lần giữ"
          defaultValue={session?.maxUnitsPerHold ?? ''}
        />
        <Input
          name="maxTicketsPerCustomer"
          type="number"
          min={1}
          label="Tối đa vé mỗi khách"
          defaultValue={session?.maxTicketsPerCustomer ?? ''}
        />
      </form>
    </Modal>
  );
}

/** Khai giá cho một khu, hoặc sửa giá đã khai. Không đổi được khu — đó là một hạng vé khác. */
function TicketTypeDialog({
  organizationId,
  eventId,
  session,
  ticketType,
  zones,
  venue,
  onClose,
}: {
  organizationId: string;
  eventId: string;
  session: AdminSession;
  ticketType: AdminTicketType | null;
  zones: AdminZone[];
  venue: AdminVenue;
  onClose: () => void;
}) {
  const toast = useToast();
  const create = useCreateTicketType(organizationId, eventId, session.id);
  const update = useUpdateTicketType(organizationId, eventId);
  const createZone = useCreateZone(organizationId, venue.id);
  const pending = create.isPending || update.isPending || createZone.isPending;

  // Hết khu chưa có giá thì mở thẳng chế độ tạo khu: đó là lý do duy nhất người ta bấm nút lúc này.
  const [newZone, setNewZone] = useState(zones.length === 0);
  const [kind, setKind] = useState<'SEATED' | 'STANDING'>('SEATED');
  const [newZoneName, setNewZoneName] = useState('');
  // Khu tạo xong nhưng khai giá hỏng: nhớ id để bấm Lưu lần nữa không tạo trùng khu.
  const [createdZoneId, setCreatedZoneId] = useState<string | null>(null);
  const [zoneId, setZoneId] = useState(zones[0]?.id ?? '');
  const [price, setPrice] = useState(String(ticketType?.priceVnd ?? ''));
  const zone = zones.find((item) => item.id === zoneId);

  const submit = async (formData: FormData) => {
    const name = String(formData.get('name') ?? '').trim();
    const priceVnd = Number(String(formData.get('priceVnd') ?? '').trim());
    if (!Number.isFinite(priceVnd)) return;

    let venueZoneId = zoneId;
    if (!ticketType && newZone) {
      if (createdZoneId) {
        venueZoneId = createdZoneId;
      } else {
        const number = (key: string) => {
          const raw = String(formData.get(key) ?? '').trim();
          return raw === '' ? undefined : Number(raw);
        };
        try {
          // Cùng API với nút “Thêm khu vực” ở trang Địa điểm: thêm khu không bị chặn khi địa điểm
          // từng có sự kiện mở bán (chỉ sửa/xoá khu cũ mới bị chặn).
          const created = await createZone.mutateAsync({
            zoneCode: String(formData.get('zoneCode') ?? '')
              .trim()
              .toUpperCase(),
            name: newZoneName.trim(),
            kind,
            // Gửi đúng bộ trường của loại khu đang chọn. Gửi thừa thì domain từ chối.
            ...(kind === 'SEATED'
              ? { rowCount: number('rowCount'), seatsPerRow: number('seatsPerRow') }
              : { capacity: number('capacity') }),
            sortOrder: venue.zones.length,
          });
          venueZoneId = created.id;
          setCreatedZoneId(created.id);
        } catch (error) {
          toast.showError(error instanceof ApiError ? error : null);
          return;
        }
      }
    }

    const options = {
      onSuccess: onClose,
      onError: (error: unknown) => toast.showError(error instanceof ApiError ? error : null),
    };

    if (ticketType) {
      update.mutate(
        { sessionId: session.id, ticketTypeId: ticketType.id, name, priceVnd },
        options,
      );
    } else {
      create.mutate({ venueZoneId, name, priceVnd }, options);
    }
  };

  const parsedPrice = Number(price);

  return (
    <Modal
      open
      onClose={onClose}
      title={ticketType ? `Sửa giá · ${ticketType.zoneCode}` : 'Thêm hạng vé'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="ticket-type-form" loading={pending}>
            Lưu
          </Button>
        </>
      }
    >
      <form id="ticket-type-form" action={submit} className="grid grid-cols-1 gap-4">
        <p className="m-0 text-muted">Suất {formatDateTime(session.startsAt)}</p>

        {ticketType ? (
          <p className="m-0">
            Khu <strong>{ticketType.zoneCode}</strong> · {ticketType.zoneName} ·{' '}
            {formatNumber(ticketType.capacity)} chỗ
          </p>
        ) : newZone ? (
          <fieldset className="grid gap-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-semibold">Khu mới của «{venue.name}»</legend>
            <div className="grid grid-cols-2 gap-3">
              <Input
                name="zoneCode"
                label="Mã khu"
                required
                maxLength={16}
                pattern="[A-Za-z0-9_\-]+"
                hint="Ví dụ: HERO, VIP-1."
              />
              <Input
                label="Tên khu"
                required
                maxLength={100}
                value={newZoneName}
                onChange={(event) => setNewZoneName(event.target.value)}
              />
            </div>
            <Select
              label="Loại khu"
              value={kind}
              onChange={(event) => setKind(event.target.value as 'SEATED' | 'STANDING')}
              options={[
                { value: 'SEATED', label: 'Khu ngồi (hàng × ghế)' },
                { value: 'STANDING', label: 'Khu đứng (sức chứa)' },
              ]}
            />
            {kind === 'SEATED' ? (
              <div className="grid grid-cols-2 gap-3">
                <Input name="rowCount" type="number" min={1} label="Số hàng" required />
                <Input name="seatsPerRow" type="number" min={1} label="Số ghế mỗi hàng" required />
              </div>
            ) : (
              <Input name="capacity" type="number" min={1} label="Sức chứa" required />
            )}
            <p className="m-0 text-[13px] text-muted">
              Số chỗ của hạng vé lấy từ khu này. Khu được thêm vào địa điểm, dùng được cho mọi sự
              kiện tại đây; vị trí trên sơ đồ chỉnh ở Địa điểm → Sơ đồ.
            </p>
            {zones.length > 0 ? (
              <button
                type="button"
                className="justify-self-start text-sm text-primary-text underline"
                onClick={() => setNewZone(false)}
              >
                Chọn khu có sẵn
              </button>
            ) : null}
          </fieldset>
        ) : (
          <Select
            label="Khu vực"
            required
            value={zoneId}
            onChange={(event) => setZoneId(event.target.value)}
            options={zones.map((item) => ({
              value: item.id,
              label: `${item.zoneCode} · ${item.name} · ${formatNumber(
                item.kind === 'SEATED' ? item.seatCount : (item.capacity ?? 0),
              )} chỗ`,
            }))}
            hint={
              <>
                Chỉ liệt kê khu chưa có giá ở suất này — mỗi khu chỉ có đúng một mức giá.{' '}
                <button
                  type="button"
                  className="text-primary-text underline"
                  onClick={() => setNewZone(true)}
                >
                  + Tạo khu mới
                </button>
              </>
            }
          />
        )}

        <Input
          // `key` để ô tên nạp lại mặc định khi đổi khu; không có nó thì defaultValue đứng yên ở
          // khu chọn đầu tiên.
          key={newZone ? 'new-zone' : zoneId}
          name="name"
          label="Tên hạng vé"
          required
          maxLength={100}
          defaultValue={ticketType?.name ?? (newZone ? '' : (zone?.name ?? ''))}
          hint="Tên khách nhìn thấy khi chọn chỗ, ví dụ “Hạng A” hay “VIP”."
        />

        <Input
          name="priceVnd"
          type="number"
          min={0}
          step={1000}
          label="Giá vé (đồng)"
          required
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          hint={
            price.trim() !== '' && Number.isFinite(parsedPrice) && parsedPrice >= 0
              ? formatVnd(parsedPrice)
              : 'Nhập số tiền một vé, đơn vị đồng.'
          }
        />
      </form>
    </Modal>
  );
}

/** Khu của địa điểm chưa được khai giá ở suất này. Rỗng nghĩa là mọi khu đều đã có giá. */
function unpricedZones(event: AdminEventDetail, session: AdminSession): AdminZone[] {
  const priced = new Set(session.ticketTypes.map((type) => type.venueZoneId));
  return event.venue.zones.filter((zone) => !priced.has(zone.id));
}

function optionalNumber(value: FormDataEntryValue | null): number | undefined {
  const raw = String(value ?? '').trim();
  if (raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}
