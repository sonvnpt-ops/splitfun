import type {
  Currency,
  ErrorCode,
  Expense,
  ExpenseAttachment,
  FeedbackItem,
  FeedbackType,
  FundKind,
  FundTransaction,
  Locale,
  NotificationItem,
  Project,
  ProjectCardDTO,
  ProjectDetailDTO,
  ProjectStatus,
  ReportLink,
  ThemeMode,
  TreasurerHandover,
  UserProfile,
} from '../shared/types';
import { t } from './i18n';

const TOKEN_KEY = 'splitfun_session_token';

export function getSessionToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export class ApiError extends Error {
  code: ErrorCode;
  status: number;
  extra?: Record<string, unknown>;

  constructor(code: ErrorCode, message: string, status: number, extra?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getSessionToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = (data.error || 'INVALID_INPUT') as ErrorCode;
    const msg = data.message || t('vi').errors[code] || 'Đã có lỗi xảy ra';
    throw new ApiError(code, msg, res.status, data);
  }
  return data as T;
}

export const api = {
  // Auth
  authConfig: () =>
    request<{
      supabaseEnabled: boolean;
      providers?: { email: boolean; google: boolean; facebook: boolean };
      configError?: string;
    }>('/api/auth/config'),
  quickDemoLogin: (userId: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/quick-demo', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  getOAuthUrl: (provider: 'google' | 'facebook') =>
    request<{ url: string }>('/api/auth/oauth-url', {
      method: 'POST',
      body: JSON.stringify({ provider }),
    }),
  exchangeOAuth: (payload: { accessToken?: string; code?: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/oauth-exchange', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  oauthLogin: (provider: 'google' | 'facebook', email?: string, displayName?: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/oauth', {
      method: 'POST',
      body: JSON.stringify({ provider, email, displayName }),
    }),
  login: (email: string, password: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (email: string, password: string, displayName: string) =>
    request<{ ok: boolean; demoOtp?: string; emailSent?: boolean; token?: string; user?: UserProfile }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({ email, password, displayName }),
      }
    ),
  requestOtp: (email: string, purpose: 'forgot' | 'unlock') =>
    request<{ ok: boolean; demoOtp?: string; emailSent?: boolean }>('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ email, purpose }),
    }),
  verifyOtp: (email: string, code: string, newPassword?: string) =>
    request<{ token: string; user: UserProfile }>('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword }),
    }),
  me: () => request<{ user: UserProfile }>('/api/auth/me'),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  logoutAll: () => request<{ ok: boolean }>('/api/auth/logout-all', { method: 'POST' }),

  // Profile
  updateProfile: (payload: { locale?: Locale; theme?: ThemeMode }) =>
    request<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateQr: (qrDataUrl: string | null) =>
    request<{ user: UserProfile }>('/api/profile/qr', {
      method: 'PUT',
      body: JSON.stringify({ qrDataUrl }),
    }),
  checkDeleteEligibility: () =>
    request<{
      leftAllProjects: boolean;
      settledAllObligations: boolean;
      notOwnerOrTreasurer: boolean;
      canDelete: boolean;
    }>('/api/profile/delete-eligibility'),
  deleteAccount: () => request<{ ok: boolean }>('/api/profile/delete', { method: 'POST' }),

  // Projects
  listProjects: () => request<{ projects: ProjectCardDTO[] }>('/api/projects'),
  createProject: (payload: {
    name: string;
    currency: Currency;
    status?: ProjectStatus;
    expenseLimitMinor?: number | null;
    startDate?: string | null;
    endDate?: string | null;
    categories?: string[];
    cloneFromProjectId?: string | null;
  }) =>
    request<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getProjectDetail: (id: string) => request<ProjectDetailDTO>(`/api/projects/${id}`),
  updateProjectSettings: (
    id: string,
    payload: {
      name?: string;
      expenseLimitMinor?: number | null;
      categories?: string[];
      startDate?: string | null;
      endDate?: string | null;
    }
  ) =>
    request<{ project: Project; overLimitCount: number }>(`/api/projects/${id}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  changeProjectStatus: (id: string, status: ProjectStatus) =>
    request<{ project: Project }>(`/api/projects/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),
  requestDeleteProject: (id: string) =>
    request<{ project: Project }>(`/api/projects/${id}/request-delete`, { method: 'POST' }),
  restoreDeleteProject: (id: string) =>
    request<{ project: Project }>(`/api/projects/${id}/restore-delete`, { method: 'POST' }),

  // Backups
  createBackup: (id: string, label?: string) =>
    request<{ backup: unknown }>(`/api/projects/${id}/backups`, {
      method: 'POST',
      body: JSON.stringify({ label }),
    }),
  restoreBackup: (id: string, backupId: string) =>
    request<{ ok: boolean }>(`/api/projects/${id}/backups/${backupId}/restore`, {
      method: 'POST',
    }),

  // Join & Members
  previewJoin: (token: string) =>
    request<{
      project: {
        id: string;
        name: string;
        status: ProjectStatus;
        currency: Currency;
        ownerName: string;
        memberCount: number;
      };
      alreadyMember: boolean;
      hasPendingRequest: boolean;
    }>(`/api/join/${token}`),
  submitJoin: (token: string) =>
    request<{ joinRequest: unknown }>(`/api/join/${token}`, { method: 'POST' }),
  regenerateInvite: (id: string) =>
    request<{ inviteToken: string }>(`/api/projects/${id}/invite/regenerate`, { method: 'POST' }),
  revokeInvite: (id: string) =>
    request<{ ok: boolean }>(`/api/projects/${id}/invite/revoke`, { method: 'POST' }),
  reviewJoinRequest: (projectId: string, reqId: string, decision: 'approve' | 'reject') =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/join-requests/${reqId}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    }),
  setMemberRole: (projectId: string, memberId: string, role: 'admin' | 'member') =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/members/${memberId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  removeMember: (projectId: string, memberId: string) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/members/${memberId}/remove`, {
      method: 'POST',
    }),
  transferOwnership: (projectId: string, newOwnerId: string) =>
    request<{ ok: boolean; stillTreasurer: boolean }>(
      `/api/projects/${projectId}/transfer-ownership`,
      {
        method: 'POST',
        body: JSON.stringify({ newOwnerId }),
      }
    ),
  getMemberQr: (projectId: string, memberId: string) =>
    request<{ displayName: string; qrDataUrl: string | null; qrUpdatedAt: string | null }>(
      `/api/projects/${projectId}/members/${memberId}/qr`
    ),

  // Expenses
  createExpense: (
    projectId: string,
    payload: {
      spentOn: string;
      title: string;
      category: string;
      amountMinor: number;
      payerId: string;
      participantIds: string[];
      companionCounts?: Record<string, number>;
      attachments: ExpenseAttachment[];
      clientRequestId: string;
    }
  ) =>
    request<{ expense: Expense }>(`/api/projects/${projectId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateExpense: (
    projectId: string,
    expId: string,
    payload: {
      spentOn: string;
      title: string;
      category: string;
      amountMinor: number;
      payerId: string;
      participantIds: string[];
      companionCounts?: Record<string, number>;
      attachments?: ExpenseAttachment[];
    }
  ) =>
    request<{ expense: Expense }>(`/api/projects/${projectId}/expenses/${expId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteExpense: (projectId: string, expId: string) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/expenses/${expId}`, {
      method: 'DELETE',
    }),
  unlockExpense: (projectId: string, expId: string) =>
    request<{ expense: Expense }>(`/api/projects/${projectId}/expenses/${expId}/unlock`, {
      method: 'POST',
    }),

  // Fund
  recordFund: (
    projectId: string,
    payload: {
      kind: FundKind;
      memberId: string;
      amountMinor: number;
      note: string;
      attachmentDataUrl?: string | null;
      clientRequestId: string;
    }
  ) =>
    request<{ transaction: FundTransaction }>(`/api/projects/${projectId}/fund`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmFundReconcile: (projectId: string) =>
    request<{ project: Project }>(`/api/projects/${projectId}/fund/reconcile-confirm`, {
      method: 'POST',
    }),
  updateInitialFund: (projectId: string, initialFundMinor: number) =>
    request<{ project: Project }>(`/api/projects/${projectId}/initial-fund`, {
      method: 'PUT',
      body: JSON.stringify({ initialFundMinor }),
    }),

  // Settlement
  confirmSettlement: (projectId: string, memberId: string) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/settlement/confirm`, {
      method: 'POST',
      body: JSON.stringify({ memberId }),
    }),
  remindSettlement: (projectId: string, memberId: string) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/settlement/remind`, {
      method: 'POST',
      body: JSON.stringify({ memberId }),
    }),

  // Handover
  startHandover: (projectId: string, toUserId: string) =>
    request<{ handover: TreasurerHandover }>(`/api/projects/${projectId}/handover/start`, {
      method: 'POST',
      body: JSON.stringify({ toUserId }),
    }),
  stepHandover: (
    projectId: string,
    handoverId: string,
    action: 'reconcile' | 'confirm_old' | 'confirm_new' | 'cancel'
  ) =>
    request<{ handover: TreasurerHandover; project: Project }>(
      `/api/projects/${projectId}/handover/${handoverId}/step`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      }
    ),

  // Report Links
  createReportLink: (projectId: string) =>
    request<{ reportLink: ReportLink }>(`/api/projects/${projectId}/report-links`, {
      method: 'POST',
    }),
  revokeReportLink: (projectId: string, linkId: string) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/report-links/${linkId}/revoke`, {
      method: 'POST',
    }),
  getReportByToken: (token: string) => request<ProjectDetailDTO>(`/api/reports/token/${token}`),

  // Notifications & Feedback & Admin
  getNotifications: () => request<{ notifications: NotificationItem[] }>('/api/notifications'),
  submitFeedback: (payload: { type: FeedbackType; body: string; attachments?: string[] }) =>
    request<{ feedback: FeedbackItem }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAdminOverview: () =>
    request<{
      feedbacks: FeedbackItem[];
      projects: Array<{
        id: string;
        name: string;
        status: ProjectStatus;
        ownerName: string;
        treasurerName: string;
        ownerId: string;
        treasurerId: string;
        activeMembers: Array<{ userId: string; displayName: string; role: string }>;
      }>;
    }>('/api/admin/overview'),
  adminReassignRoles: (payload: {
    projectId: string;
    newOwnerId?: string;
    newTreasurerId?: string;
    reason: string;
  }) =>
    request<{ ok: boolean }>('/api/admin/reassign-roles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
