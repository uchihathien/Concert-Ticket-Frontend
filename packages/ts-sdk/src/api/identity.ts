import type { ApiClient } from '../http/client';
import type {
  AuditEntry,
  AuditLogParams,
  CreateOrganizationRequest,
  CreatedOrganization,
  AddMemberRequest,
  AssignmentTarget,
  GrantMemberRequest,
  GrantMemberResult,
  InvitationCreated,
  InviteMemberRequest,
  Member,
  MemberCandidate,
  MyCheckinEvents,
  MyInvitation,
  MyPermissions,
  OrganizationRole,
  OrganizationSummary,
  PendingInvitation,
  RoleView,
  StaffMember,
} from '../types/identity';

/**
 * `identity-service` qua api-gateway (`/v1/organizations/**`, `/v1/me/**`, `/v1/invitations/**`,
 * `/v1/platform/organizations`).
 *
 * `/internal/**` cố ý không có route ở gateway — frontend không gọi được và không nên gọi.
 */

/**
 * Ai đang thao tác lên tổ chức.
 *
 * `organization` (mặc định) là thành viên của chính tổ chức. `platform` là superadmin: họ không phải
 * thành viên, nên `/v1/organizations/{id}` cố ý trả 404 và phải đi qua `/v1/platform/organizations/{id}`.
 */
export type OrganizationScope = 'organization' | 'platform';

function organizationPath(organizationId: string, scope: OrganizationScope): string {
  return scope === 'platform'
    ? `/v1/platform/organizations/${organizationId}`
    : `/v1/organizations/${organizationId}`;
}

export async function getMyOrganizations(client: ApiClient): Promise<OrganizationSummary[]> {
  const response = await client.get<OrganizationSummary[]>('/v1/me/organizations');
  return response.data;
}

/** Pending invitations for the email attached to the authenticated account. */
export async function getMyPendingInvitations(client: ApiClient): Promise<MyInvitation[]> {
  const response = await client.get<MyInvitation[]>('/v1/me/invitations');
  return response.data;
}

/** Accepts one of the current user's invitations; the server verifies the account email. */
export async function acceptMyInvitation(
  client: ApiClient,
  invitationId: string,
): Promise<OrganizationSummary> {
  const response = await client.post<OrganizationSummary>(
    `/v1/me/invitations/${encodeURIComponent(invitationId)}/accept`,
  );
  return response.data;
}

export async function getOrganization(
  client: ApiClient,
  organizationId: string,
  scope: OrganizationScope = 'organization',
): Promise<OrganizationSummary> {
  const response = await client.get<OrganizationSummary>(organizationPath(organizationId, scope));
  return response.data;
}

export async function getMembers(
  client: ApiClient,
  organizationId: string,
  scope: OrganizationScope = 'organization',
): Promise<Member[]> {
  const response = await client.get<Member[]>(`${organizationPath(organizationId, scope)}/members`);
  return response.data;
}

export async function inviteMember(
  client: ApiClient,
  organizationId: string,
  request: InviteMemberRequest,
  idempotencyKey?: string,
): Promise<InvitationCreated> {
  const response = await client.post<InvitationCreated>(
    `/v1/organizations/${organizationId}/invitations`,
    request,
    { idempotencyKey },
  );
  return response.data;
}

export async function acceptInvitation(
  client: ApiClient,
  token: string,
): Promise<OrganizationSummary> {
  const response = await client.post<OrganizationSummary>(
    `/v1/invitations/${encodeURIComponent(token)}/accept`,
  );
  return response.data;
}

/** Danh sách toàn hệ thống — chỉ superadmin. `limit` bị backend chặn trần ở 200. */
export async function listPlatformOrganizations(
  client: ApiClient,
  params: { limit?: number; offset?: number } = {},
): Promise<OrganizationSummary[]> {
  const query = new URLSearchParams({
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  const response = await client.get<OrganizationSummary[]>(
    `/v1/platform/organizations?${query.toString()}`,
  );
  return response.data;
}

export async function createOrganization(
  client: ApiClient,
  request: CreateOrganizationRequest,
  idempotencyKey?: string,
): Promise<CreatedOrganization> {
  const response = await client.post<CreatedOrganization>('/v1/platform/organizations', request, {
    idempotencyKey,
  });
  return response.data;
}

/* ---------------------------------------------------------------------------
 * Phân quyền, quản lý thành viên, phiên đăng nhập và nhật ký kiểm toán.
 * ------------------------------------------------------------------------- */

/** Ma trận vai trò → quyền. Hằng số của hệ thống, nhưng vẫn đọc từ API để app không chép lại nó. */
export async function getRoles(client: ApiClient): Promise<RoleView[]> {
  const response = await client.get<RoleView[]>('/v1/roles');
  return response.data;
}

/** Quyền của chính người đang đăng nhập, theo từng tổ chức. */
export async function getMyPermissions(client: ApiClient): Promise<MyPermissions> {
  const response = await client.get<MyPermissions>('/v1/me/permissions');
  return response.data;
}

/**
 * Đổi tên hiển thị của tổ chức. Slug **không** đổi theo.
 *
 * Cố ý: slug đã nằm trong đường dẫn công khai của sự kiện và trong liên kết khách đã lưu. Đổi tên
 * là việc thường (sai chính tả, đổi thương hiệu); đổi slug thì làm chết liên kết cũ, nên nó phải
 * là một quyết định riêng chứ không phải hệ quả âm thầm của một lần sửa lỗi gõ.
 */
export async function renameOrganization(
  client: ApiClient,
  organizationId: string,
  name: string,
  scope: OrganizationScope = 'organization',
): Promise<OrganizationSummary> {
  const response = await client.patch<OrganizationSummary>(organizationPath(organizationId, scope), {
    name,
  });
  return response.data;
}

export async function changeMemberRole(
  client: ApiClient,
  organizationId: string,
  userId: string,
  role: OrganizationRole,
  scope: OrganizationScope = 'organization',
): Promise<Member[]> {
  const response = await client.patch<Member[]>(
    `${organizationPath(organizationId, scope)}/members/${userId}`,
    { role },
  );
  return response.data;
}

export async function removeMember(
  client: ApiClient,
  organizationId: string,
  userId: string,
  scope: OrganizationScope = 'organization',
): Promise<Member[]> {
  const response = await client.delete<Member[]>(
    `${organizationPath(organizationId, scope)}/members/${userId}`,
  );
  return response.data;
}

/**
 * Buộc một thành viên đăng xuất khỏi mọi thiết bị.
 *
 * Khác với việc gỡ họ khỏi tổ chức: gỡ thành viên có hiệu lực ngay vì backend tra membership ở mỗi
 * request. Lệnh này lo phần danh tính — access token đã phát vẫn sống tới 15 phút nếu không có nó.
 */
export async function revokeMemberSessions(
  client: ApiClient,
  organizationId: string,
  userId: string,
  reason?: string,
  scope: OrganizationScope = 'organization',
): Promise<void> {
  const query = reason ? `?reason=${encodeURIComponent(reason)}` : '';
  await client.delete<void>(
    `${organizationPath(organizationId, scope)}/members/${userId}/sessions${query}`,
  );
}

/**
 * Nhờ Keycloak gửi thư đặt lại mật khẩu cho một thành viên.
 *
 * Đây là đường **thứ hai**: đường chính là người dùng tự bấm "Quên mật khẩu?" trên trang đăng nhập
 * của Keycloak. Dùng khi họ không tự làm được — gõ sai email lúc đăng ký, hoặc hộp thư chung không
 * ai đọc.
 *
 * Không trả về liên kết đặt lại, và đó là cố ý: trả về nghĩa là quản trị viên cầm được chìa khoá
 * vào tài khoản của nhân viên.
 */
export async function sendMemberPasswordReset(
  client: ApiClient,
  organizationId: string,
  userId: string,
  scope: OrganizationScope = 'organization',
): Promise<void> {
  await client.post<void>(`${organizationPath(organizationId, scope)}/members/${userId}/password-reset`);
}

export async function getPendingInvitations(
  client: ApiClient,
  organizationId: string,
  scope: OrganizationScope = 'organization',
): Promise<PendingInvitation[]> {
  const response = await client.get<PendingInvitation[]>(
    `${organizationPath(organizationId, scope)}/invitations`,
  );
  return response.data;
}

export async function revokeInvitation(
  client: ApiClient,
  organizationId: string,
  invitationId: string,
  scope: OrganizationScope = 'organization',
): Promise<void> {
  await client.delete<void>(`${organizationPath(organizationId, scope)}/invitations/${invitationId}`);
}

export async function getAuditLogs(
  client: ApiClient,
  organizationId: string,
  params: AuditLogParams = {},
  scope: OrganizationScope = 'organization',
): Promise<AuditEntry[]> {
  const response = await client.get<AuditEntry[]>(
    `${organizationPath(organizationId, scope)}/audit-logs?${auditQuery(params)}`,
  );
  return response.data;
}

/** Nhật ký xuyên tổ chức — chỉ superadmin. */
export async function getPlatformAuditLogs(
  client: ApiClient,
  params: AuditLogParams = {},
): Promise<AuditEntry[]> {
  const response = await client.get<AuditEntry[]>(`/v1/platform/audit-logs?${auditQuery(params)}`);
  return response.data;
}

/** Nền tảng gắn thẳng một người vào tổ chức; rơi về lời mời nếu họ chưa từng đăng nhập. */
export async function grantMember(
  client: ApiClient,
  organizationId: string,
  request: GrantMemberRequest,
  idempotencyKey?: string,
): Promise<GrantMemberResult> {
  const response = await client.post<GrantMemberResult>(
    `/v1/platform/organizations/${organizationId}/members`,
    request,
    { idempotencyKey },
  );
  return response.data;
}

export async function suspendOrganization(
  client: ApiClient,
  organizationId: string,
): Promise<OrganizationSummary> {
  const response = await client.post<OrganizationSummary>(
    `/v1/platform/organizations/${organizationId}/suspend`,
  );
  return response.data;
}

export async function activateOrganization(
  client: ApiClient,
  organizationId: string,
): Promise<OrganizationSummary> {
  const response = await client.post<OrganizationSummary>(
    `/v1/platform/organizations/${organizationId}/activate`,
  );
  return response.data;
}

/**
 * Tham số nào rỗng thì **bỏ hẳn** khỏi query string.
 *
 * `action=` (chuỗi rỗng) không giống `action` vắng mặt: phía backend đọc nó thành chuỗi rỗng chứ
 * không phải null, và bộ lọc `action = ''` không khớp dòng nào — màn hình trống trong khi nhật ký
 * đầy dữ liệu.
 */
function auditQuery(params: AuditLogParams): string {
  const query = new URLSearchParams({
    limit: String(params.limit ?? 50),
    offset: String(params.offset ?? 0),
  });
  if (params.action) query.set('action', params.action);
  if (params.from) query.set('from', params.from);
  if (params.to) query.set('to', params.to);
  return query.toString();
}

/* ---------------------------------------------------------------------------
 * Thêm thành viên đã đăng ký
 * ------------------------------------------------------------------------- */

function membersPath(organizationId: string): string {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/members`;
}

/**
 * Tìm một tài khoản NexaTicket theo email hoặc số điện thoại CHÍNH XÁC (không tìm mờ).
 *
 * Không thấy: `ApiError` 404 `USER_NOT_REGISTERED`. Nhiều tài khoản cùng SĐT: 409
 * `CONTACT_AMBIGUOUS`.
 */
export async function lookupMember(
  client: ApiClient,
  organizationId: string,
  contact: string,
): Promise<MemberCandidate> {
  const response = await client.get<MemberCandidate>(
    `${membersPath(organizationId)}/lookup?contact=${encodeURIComponent(contact)}`,
  );
  return response.data;
}

/** Thêm một tài khoản đã đăng ký vào tổ chức. Trả lại bảng thành viên mới. */
export async function addMember(
  client: ApiClient,
  organizationId: string,
  request: AddMemberRequest,
): Promise<Member[]> {
  const response = await client.post<Member[]>(membersPath(organizationId), request);
  return response.data;
}

/* ---------------------------------------------------------------------------
 * Phân công soát vé — `/v1/organizations/{id}/staff`
 * ------------------------------------------------------------------------- */

function staffPath(organizationId: string): string {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/staff`;
}

/** Thành viên vai Staff kèm mọi phân công (kể cả đã hết hạn). */
export async function getStaff(client: ApiClient, organizationId: string): Promise<StaffMember[]> {
  const response = await client.get<StaffMember[]>(staffPath(organizationId));
  return response.data;
}

/**
 * Đặt lại phân công CÒN HIỆU LỰC của một Staff thành đúng `targets` — theo cả sự kiện hoặc từng suất.
 * Rỗng là gỡ hết; phân công đã hết hạn được giữ làm lịch sử.
 */
export async function setStaffAssignments(
  client: ApiClient,
  organizationId: string,
  userId: string,
  targets: AssignmentTarget[],
): Promise<StaffMember[]> {
  const response = await client.put<StaffMember[]>(
    `${staffPath(organizationId)}/${encodeURIComponent(userId)}/events`,
    {
      assignments: targets.map((target) => ({
        eventId: target.eventId,
        eventSessionId: target.eventSessionId ?? null,
      })),
    },
  );
  return response.data;
}

/** Bản cũ: gán theo cả sự kiện. */
export async function setStaffEvents(
  client: ApiClient,
  organizationId: string,
  userId: string,
  eventIds: string[],
): Promise<StaffMember[]> {
  return setStaffAssignments(
    client,
    organizationId,
    userId,
    eventIds.map((eventId) => ({ eventId })),
  );
}

/**
 * @deprecated dùng `getMyCheckinAssignments` (ticketing) — có hạn và theo suất.
 */
/** Sự kiện mà chính người gọi được soát — app soát vé dùng để chỉ hiện đúng những suất đó. */
export async function getMyCheckinEvents(
  client: ApiClient,
  organizationId: string,
): Promise<MyCheckinEvents> {
  const response = await client.get<MyCheckinEvents>(`${staffPath(organizationId)}/me/events`);
  return response.data;
}
