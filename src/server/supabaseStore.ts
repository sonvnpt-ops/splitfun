import { createClient, type SupabaseClient, type User as SupabaseUser } from '@supabase/supabase-js';
import { normalizeCompanionCounts } from '../shared/finance';
import { sanitizeAvatarUrl } from '../shared/validation';
import type {
  ActivityLog,
  AuthProvider,
  Expense,
  FeedbackItem,
  FundTransaction,
  JoinRequest,
  Locale,
  NotificationItem,
  Project,
  ProjectBackup,
  ProjectMember,
  ReportLink,
  SettlementPayment,
  ThemeMode,
  TreasurerHandover,
  UserProfile,
} from '../shared/types';

export interface SplitFunDbData {
  users: Record<string, UserProfile>;
  projects: Record<string, Project>;
  members: ProjectMember[];
  joinRequests: JoinRequest[];
  expenses: Expense[];
  fundTransactions: FundTransaction[];
  settlementPayments: SettlementPayment[];
  handovers: TreasurerHandover[];
  backups: ProjectBackup[];
  reportLinks: ReportLink[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
  feedbacks: FeedbackItem[];
}

export interface SupabaseEnvInput {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  APP_URL?: string;
}

export interface SnapshotIds {
  projects: Set<string>;
  members: Set<string>;
  joinRequests: Set<string>;
  expenses: Set<string>;
  fundTransactions: Set<string>;
  settlementPayments: Set<string>;
  handovers: Set<string>;
  backups: Set<string>;
  reportLinks: Set<string>;
  notifications: Set<string>;
  activityLogs: Set<string>;
  feedbacks: Set<string>;
}

function cleanEnv(raw: string | undefined): string {
  return (raw || '').trim().replace(/^["']|["']$/g, '').trim();
}

function readNodeEnv(name: keyof SupabaseEnvInput): string | undefined {
  if (typeof process !== 'undefined' && process.env) {
    return process.env[name];
  }
  return undefined;
}

export function getEnvConfig(env?: SupabaseEnvInput) {
  const url = cleanEnv(env?.SUPABASE_URL ?? readNodeEnv('SUPABASE_URL'));
  const anonKey = cleanEnv(env?.SUPABASE_ANON_KEY ?? readNodeEnv('SUPABASE_ANON_KEY'));
  const serviceRoleKey = cleanEnv(
    env?.SUPABASE_SERVICE_ROLE_KEY ?? readNodeEnv('SUPABASE_SERVICE_ROLE_KEY')
  );
  return { url, anonKey, serviceRoleKey };
}

export function isSupabaseEnabled(env?: SupabaseEnvInput): boolean {
  const { url, anonKey, serviceRoleKey } = getEnvConfig(env);
  return Boolean(url && anonKey && serviceRoleKey);
}

let cachedAdmin: SupabaseClient | null = null;
let cachedAdminSig = '';
let cachedAuth: SupabaseClient | null = null;
let cachedAuthSig = '';

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const padded = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isNonServiceRoleKey(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return true;
  const parts = key.split('.');
  if (parts.length === 3) {
    const payload = decodeBase64UrlJson(parts[1]);
    if (payload && typeof payload.role === 'string' && payload.role !== 'service_role') {
      return true;
    }
  }
  return false;
}

function getAdminClient(env?: SupabaseEnvInput): SupabaseClient {
  const { url, serviceRoleKey } = getEnvConfig(env);
  if (!url || !serviceRoleKey) {
    throw new Error('Supabase server credentials are not configured');
  }
  if (isNonServiceRoleKey(serviceRoleKey)) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY đang điền nhầm thành anon/publishable key. Hãy vào Supabase Dashboard → Project Settings → API Keys, sao chép đúng service_role (hoặc Secret key sb_secret_...) cập nhật lại trong Secrets.'
    );
  }
  const sig = `${url}::${serviceRoleKey}`;
  if (!cachedAdmin || cachedAdminSig !== sig) {
    cachedAdmin = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedAdminSig = sig;
  }
  return cachedAdmin;
}

function getAuthClient(env?: SupabaseEnvInput): SupabaseClient {
  const { url, anonKey } = getEnvConfig(env);
  if (!url || !anonKey) {
    throw new Error('Supabase auth credentials are not configured');
  }
  const sig = `${url}::${anonKey}`;
  if (!cachedAuth || cachedAuthSig !== sig) {
    cachedAuth = createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        flowType: 'implicit',
      },
    });
    cachedAuthSig = sig;
  }
  return cachedAuth;
}

function normalizeProvider(raw: unknown): AuthProvider {
  if (raw === 'google' || raw === 'facebook' || raw === 'email') return raw;
  return 'email';
}

function extractSupabaseAvatarUrl(su: SupabaseUser): string | undefined {
  const meta = (su.user_metadata || {}) as Record<string, unknown>;
  const candidates = [meta.avatar_url, meta.picture];
  for (const raw of candidates) {
    const safe = sanitizeAvatarUrl(raw);
    if (safe) return safe;
  }
  return undefined;
}

function mapSupabaseUserToProfile(su: SupabaseUser, existing?: UserProfile): UserProfile {
  const meta = (su.user_metadata || {}) as Record<string, unknown>;
  const appMeta = (su.app_metadata || {}) as Record<string, unknown>;
  const displayName =
    existing?.displayName ||
    String(meta.display_name || meta.full_name || meta.name || su.email?.split('@')[0] || 'Thành viên').trim();
  return {
    id: su.id,
    displayName,
    email: existing?.email || su.email || '',
    provider: existing?.provider || normalizeProvider(appMeta.provider),
    avatarUrl: existing?.avatarUrl || extractSupabaseAvatarUrl(su),
    qrDataUrl: existing?.qrDataUrl ?? null,
    qrUpdatedAt: existing?.qrUpdatedAt ?? null,
    locale: existing?.locale || 'vi',
    theme: existing?.theme || 'system',
    isAdmin: existing?.isAdmin ?? false,
    failedAttempts: existing?.failedAttempts ?? 0,
    lockedUntil: existing?.lockedUntil ?? null,
    deletedAt: existing?.deletedAt ?? null,
    createdAt: existing?.createdAt || su.created_at || new Date().toISOString(),
  };
}

export async function ensureSupabaseProfile(
  su: SupabaseUser,
  usersMap: Record<string, UserProfile>,
  env?: SupabaseEnvInput
): Promise<UserProfile> {
  const admin = getAdminClient(env);
  const existing = usersMap[su.id];
  const oauthAvatar = extractSupabaseAvatarUrl(su);
  const profile = mapSupabaseUserToProfile(su, existing);
  if (!existing) {
    const { data: row } = await admin.from('profiles').select('*').eq('id', su.id).maybeSingle();
    if (row) {
      const hydrated = rowToProfile(row);
      if (!hydrated.deletedAt && !hydrated.avatarUrl && oauthAvatar) {
        hydrated.avatarUrl = oauthAvatar;
        await admin.from('profiles').update({ avatar_url: oauthAvatar }).eq('id', su.id);
      }
      usersMap[su.id] = hydrated;
      return hydrated;
    }
    await admin.from('profiles').upsert(profileToRow(profile), { onConflict: 'id' });
    usersMap[su.id] = profile;
    return profile;
  }
  if (!existing.deletedAt && !existing.avatarUrl && oauthAvatar) {
    existing.avatarUrl = oauthAvatar;
    await admin.from('profiles').update({ avatar_url: oauthAvatar }).eq('id', su.id);
  }
  return existing;
}

export async function verifySupabaseBearerToken(
  token: string,
  usersMap: Record<string, UserProfile>,
  env?: SupabaseEnvInput
): Promise<UserProfile | null> {
  if (!token) return null;
  try {
    const admin = getAdminClient(env);
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return null;
    const profile = await ensureSupabaseProfile(data.user, usersMap, env);
    if (profile.deletedAt) return null;
    return profile;
  } catch {
    return null;
  }
}

export async function signInWithSupabaseEmail(
  email: string,
  password: string,
  usersMap: Record<string, UserProfile>,
  env?: SupabaseEnvInput
): Promise<{ token: string; user: UserProfile }> {
  const auth = getAuthClient(env);
  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) {
    throw new Error(error?.message || 'Email hoặc mật khẩu không đúng');
  }
  const user = await ensureSupabaseProfile(data.user, usersMap, env);
  if (user.deletedAt) {
    throw new Error('Tài khoản đã bị xóa');
  }
  return { token: data.session.access_token, user };
}

export async function signUpWithSupabaseEmail(
  email: string,
  password: string,
  displayName: string,
  usersMap: Record<string, UserProfile>,
  env?: SupabaseEnvInput
): Promise<{ token?: string; user?: UserProfile }> {
  const auth = getAuthClient(env);
  const { data, error } = await auth.auth.signUp({
    email,
    password,
    options: {
      data: { display_name: displayName },
    },
  });
  if (error) {
    throw new Error(error.message);
  }
  if (data.session && data.user) {
    const user = await ensureSupabaseProfile(data.user, usersMap, env);
    return { token: data.session.access_token, user };
  }
  return {};
}

export async function requestSupabaseOtp(
  email: string,
  purpose: 'forgot' | 'unlock',
  env?: SupabaseEnvInput
): Promise<void> {
  const auth = getAuthClient(env);
  if (purpose === 'forgot') {
    const { error } = await auth.auth.resetPasswordForEmail(email);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await auth.auth.signInWithOtp({ email });
    if (error) throw new Error(error.message);
  }
}

export async function verifySupabaseOtp(
  email: string,
  code: string,
  usersMap: Record<string, UserProfile>,
  newPassword?: string,
  env?: SupabaseEnvInput
): Promise<{ token: string; user: UserProfile }> {
  const auth = getAuthClient(env);
  const admin = getAdminClient(env);
  const typesToTry: Array<'signup' | 'email' | 'recovery'> = newPassword
    ? ['recovery', 'email']
    : ['signup', 'email'];

  let verifiedSession: { access_token: string; user: SupabaseUser } | null = null;
  let lastError = 'Mã OTP không đúng hoặc đã hết hạn';

  for (const type of typesToTry) {
    const { data, error } = await auth.auth.verifyOtp({
      email,
      token: code,
      type,
    });
    if (!error && data.session && data.user) {
      verifiedSession = { access_token: data.session.access_token, user: data.user };
      break;
    }
    if (error) lastError = error.message;
  }

  if (!verifiedSession) {
    throw new Error(lastError);
  }

  if (newPassword) {
    const { error: pwErr } = await admin.auth.admin.updateUserById(verifiedSession.user.id, {
      password: newPassword,
    });
    if (pwErr) throw new Error(pwErr.message);
  }

  const user = await ensureSupabaseProfile(verifiedSession.user, usersMap, env);
  return { token: verifiedSession.access_token, user };
}

export interface SupabaseProvidersStatus {
  email: boolean;
  google: boolean;
  facebook: boolean;
  error?: string;
}

export async function getSupabaseEnabledProviders(
  env?: SupabaseEnvInput
): Promise<SupabaseProvidersStatus> {
  const { url, anonKey } = getEnvConfig(env);
  if (!url || !anonKey) {
    return { email: true, google: true, facebook: true };
  }
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, {
      headers: { apikey: anonKey },
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as {
        message?: string;
        msg?: string;
        error_description?: string;
      };
      const detail = errBody.message || errBody.msg || errBody.error_description || '';
      return {
        email: true,
        google: false,
        facebook: false,
        error: `Không kết nối được Supabase Auth (HTTP ${res.status}${
          detail ? `: ${detail}` : ''
        }). Hãy kiểm tra lại SUPABASE_URL và SUPABASE_ANON_KEY trong biến môi trường/Secrets của server.`,
      };
    }
    const data = (await res.json()) as { external?: Record<string, boolean> };
    const ext = data.external || {};
    return {
      email: ext.email !== false,
      google: Boolean(ext.google),
      facebook: Boolean(ext.facebook),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    return {
      email: true,
      google: false,
      facebook: false,
      error: `Không kết nối được tới SUPABASE_URL${
        msg ? ` (${msg})` : ''
      }. Hãy kiểm tra lại giá trị SUPABASE_URL trong biến môi trường/Secrets.`,
    };
  }
}

export async function getSupabaseOAuthUrl(
  provider: 'google' | 'facebook',
  redirectTo: string,
  env?: SupabaseEnvInput
): Promise<string> {
  const label = provider === 'google' ? 'Google' : 'Facebook';
  const providers = await getSupabaseEnabledProviders(env);
  if (providers.error) {
    throw new Error(providers.error);
  }
  if (!providers[provider]) {
    throw new Error(
      `Đăng nhập ${label} chưa được bật trên dự án Supabase. Vui lòng bật ${label} trong Supabase Dashboard → Authentication → Providers (hoặc đăng nhập bằng Email & Mật khẩu).`
    );
  }
  const auth = getAuthClient(env);
  const { data, error } = await auth.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) {
    throw new Error(error?.message || 'Không khởi tạo được đăng nhập OAuth');
  }

  try {
    const probe = await fetch(data.url, { method: 'GET', redirect: 'manual' });
    if (probe.status >= 400) {
      const errBody = (await probe.json().catch(() => ({}))) as {
        msg?: string;
        error_description?: string;
      };
      const rawMsg = errBody.msg || errBody.error_description || '';
      if (rawMsg.toLowerCase().includes('missing oauth secret')) {
        throw new Error(
          `Supabase đã bật ${label} nhưng thiếu Client ID hoặc Client Secret. Hãy vào Supabase Dashboard → Authentication → Providers → ${label}, điền đầy đủ Client ID & Client Secret rồi bấm Save.`
        );
      }
      if (rawMsg.toLowerCase().includes('not enabled')) {
        throw new Error(
          `Đăng nhập ${label} chưa được bật trên dự án Supabase. Vui lòng bật ${label} trong Supabase Dashboard → Authentication → Providers.`
        );
      }
      if (rawMsg) {
        throw new Error(rawMsg);
      }
    }
  } catch (probeErr) {
    if (probeErr instanceof Error && !probeErr.message.includes('fetch')) {
      throw probeErr;
    }
  }

  return data.url;
}

export async function exchangeSupabaseOAuth(
  params: { accessToken?: string; code?: string },
  usersMap: Record<string, UserProfile>,
  env?: SupabaseEnvInput
): Promise<{ token: string; user: UserProfile }> {
  const auth = getAuthClient(env);
  if (params.accessToken) {
    const user = await verifySupabaseBearerToken(params.accessToken, usersMap, env);
    if (!user) throw new Error('Phiên đăng nhập OAuth không hợp lệ');
    return { token: params.accessToken, user };
  }
  if (params.code) {
    const { data, error } = await auth.auth.exchangeCodeForSession(params.code);
    if (error || !data.session || !data.user) {
      throw new Error(error?.message || 'Không xác thực được phiên OAuth');
    }
    const user = await ensureSupabaseProfile(data.user, usersMap, env);
    return { token: data.session.access_token, user };
  }
  throw new Error('Thiếu thông tin xác thực OAuth');
}

export async function signOutSupabaseUser(
  token: string,
  scope: 'local' | 'global',
  env?: SupabaseEnvInput
): Promise<void> {
  try {
    const admin = getAdminClient(env);
    await admin.auth.admin.signOut(token, scope);
  } catch {
    // Ignore errors on signout if token already expired
  }
}

// ---- Row Mappers ----
function rowToProfile(r: Record<string, unknown>): UserProfile {
  return {
    id: String(r.id),
    displayName: String(r.display_name || 'Thành viên'),
    email: String(r.email || ''),
    provider: normalizeProvider(r.provider),
    avatarUrl: sanitizeAvatarUrl(r.avatar_url),
    qrDataUrl: typeof r.qr_data_url === 'string' ? r.qr_data_url : null,
    qrUpdatedAt: typeof r.qr_updated_at === 'string' ? r.qr_updated_at : null,
    locale: (r.locale === 'en' ? 'en' : 'vi') as Locale,
    theme: (r.theme === 'light' || r.theme === 'dark' ? r.theme : 'system') as ThemeMode,
    isAdmin: Boolean(r.is_admin),
    failedAttempts: Number(r.failed_attempts || 0),
    lockedUntil: typeof r.locked_until === 'string' ? r.locked_until : null,
    deletedAt: typeof r.deleted_at === 'string' ? r.deleted_at : null,
    createdAt: String(r.created_at || new Date().toISOString()),
  };
}

function profileToRow(u: UserProfile) {
  return {
    id: u.id,
    display_name: u.displayName,
    email: u.email,
    provider: u.provider,
    avatar_url: u.avatarUrl ?? null,
    qr_data_url: u.qrDataUrl ?? null,
    qr_updated_at: u.qrUpdatedAt ?? null,
    locale: u.locale,
    theme: u.theme,
    is_admin: u.isAdmin,
    failed_attempts: u.failedAttempts,
    locked_until: u.lockedUntil ?? null,
    deleted_at: u.deletedAt ?? null,
    created_at: u.createdAt,
  };
}

function rowToProject(r: Record<string, unknown>): Project {
  return {
    id: String(r.id),
    name: String(r.name),
    status: (r.status === 'active' || r.status === 'ended' ? r.status : 'preparing') as Project['status'],
    currency: (r.currency === 'USD' ? 'USD' : 'VND') as Project['currency'],
    expenseLimitMinor: r.expense_limit_minor != null ? Number(r.expense_limit_minor) : null,
    startDate: typeof r.start_date === 'string' ? r.start_date : null,
    endDate: typeof r.end_date === 'string' ? r.end_date : null,
    ownerId: String(r.owner_id),
    treasurerId: String(r.treasurer_id),
    inviteToken: String(r.invite_token),
    inviteRevokedAt: typeof r.invite_revoked_at === 'string' ? r.invite_revoked_at : null,
    categories: Array.isArray(r.categories) ? (r.categories as string[]) : [],
    deleteRequestedAt: typeof r.delete_requested_at === 'string' ? r.delete_requested_at : null,
    statusBeforeDelete:
      r.status_before_delete === 'preparing' ||
      r.status_before_delete === 'active' ||
      r.status_before_delete === 'ended'
        ? r.status_before_delete
        : null,
    fundUnreconciled: Boolean(r.fund_unreconciled),
    initialFundMinor:
      r.initial_fund_minor != null ? Math.max(0, Math.round(Number(r.initial_fund_minor))) : 0,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function projectToRow(p: Project, includeInitialFund = true) {
  return {
    id: p.id,
    name: p.name,
    status: p.status,
    currency: p.currency,
    expense_limit_minor: p.expenseLimitMinor,
    start_date: p.startDate,
    end_date: p.endDate,
    owner_id: p.ownerId,
    treasurer_id: p.treasurerId,
    invite_token: p.inviteToken,
    invite_revoked_at: p.inviteRevokedAt,
    categories: p.categories,
    delete_requested_at: p.deleteRequestedAt,
    status_before_delete: p.statusBeforeDelete,
    fund_unreconciled: p.fundUnreconciled,
    ...(includeInitialFund ? { initial_fund_minor: Math.max(0, Math.round(p.initialFundMinor ?? 0)) } : {}),
    created_at: p.createdAt,
    updated_at: p.updatedAt,
  };
}

export async function loadStateFromSupabase(env?: SupabaseEnvInput): Promise<SplitFunDbData> {
  const admin = getAdminClient(env);
  const [
    profilesRes,
    projectsRes,
    membersRes,
    joinReqRes,
    expensesRes,
    fundRes,
    settleRes,
    handoversRes,
    backupsRes,
    reportRes,
    notifRes,
    logsRes,
    fbRes,
  ] = await Promise.all([
    admin.from('profiles').select('*'),
    admin.from('projects').select('*'),
    admin.from('project_members').select('*'),
    admin.from('join_requests').select('*'),
    admin.from('expenses').select('*'),
    admin.from('fund_transactions').select('*'),
    admin.from('settlement_payments').select('*'),
    admin.from('treasurer_handovers').select('*'),
    admin.from('project_backups').select('*'),
    admin.from('report_links').select('*'),
    admin.from('notifications').select('*'),
    admin.from('activity_logs').select('*'),
    admin.from('feedbacks').select('*'),
  ]);

  for (const res of [
    profilesRes,
    projectsRes,
    membersRes,
    joinReqRes,
    expensesRes,
    fundRes,
    settleRes,
    handoversRes,
    backupsRes,
    reportRes,
    notifRes,
    logsRes,
    fbRes,
  ]) {
    if (res.error) {
      const msg = res.error.message || '';
      if (
        msg.includes('schema cache') ||
        msg.includes('Could not find the table') ||
        msg.includes('does not exist')
      ) {
        throw new Error(
          'Chưa tạo bảng dữ liệu trên Supabase. Hãy mở Supabase Dashboard → SQL Editor, chạy tệp supabase/migrations/0001_splitfun_schema.sql rồi thử lại.'
        );
      }
      if (msg.toLowerCase().includes('permission denied')) {
        throw new Error(
          'Không có quyền truy cập bảng trên Supabase (permission denied). Hãy kiểm tra lại SUPABASE_SERVICE_ROLE_KEY trong Secrets phải là service_role / Secret key (không phải anon key), và chạy lệnh GRANT quyền cho service_role trong SQL Editor.'
        );
      }
      throw new Error(`Supabase query failed: ${msg}`);
    }
  }

  const users: Record<string, UserProfile> = {};
  for (const row of profilesRes.data || []) {
    const u = rowToProfile(row);
    users[u.id] = u;
  }

  const projects: Record<string, Project> = {};
  for (const row of projectsRes.data || []) {
    const p = rowToProject(row);
    projects[p.id] = p;
  }

  const members: ProjectMember[] = (membersRes.data || []).map((r) => ({
    projectId: String(r.project_id),
    userId: String(r.user_id),
    role: r.role as ProjectMember['role'],
    status: r.status as ProjectMember['status'],
    joinedAt: String(r.joined_at),
    leftAt: typeof r.left_at === 'string' ? r.left_at : null,
  }));

  const joinRequests: JoinRequest[] = (joinReqRes.data || []).map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    userId: String(r.user_id),
    status: r.status as JoinRequest['status'],
    reviewedBy: typeof r.reviewed_by === 'string' ? r.reviewed_by : null,
    createdAt: String(r.created_at),
  }));

  const expenses: Expense[] = (expensesRes.data || []).map((r) => {
    const participantIds = Array.isArray(r.participant_ids) ? (r.participant_ids as string[]) : [];
    const normalizedCompanions = normalizeCompanionCounts(
      participantIds,
      r.companion_counts as Record<string, unknown> | null | undefined
    );
    return {
      id: String(r.id),
      projectId: String(r.project_id),
      spentOn: String(r.spent_on),
      title: String(r.title),
      category: String(r.category),
      amountMinor: Number(r.amount_minor),
      payerId: String(r.payer_id),
      participantIds,
      ...(Object.keys(normalizedCompanions).length > 0
        ? { companionCounts: normalizedCompanions }
        : {}),
      attachments: Array.isArray(r.attachments) ? (r.attachments as Expense['attachments']) : [],
      createdBy: String(r.created_by),
      lockedAt: typeof r.locked_at === 'string' ? r.locked_at : null,
      clientRequestId: String(r.client_request_id),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  });

  const fundTransactions: FundTransaction[] = (fundRes.data || []).map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    kind: r.kind as FundTransaction['kind'],
    memberId: String(r.member_id),
    amountMinor: Number(r.amount_minor),
    note: String(r.note),
    attachmentDataUrl: typeof r.attachment_data_url === 'string' ? r.attachment_data_url : null,
    clientRequestId: String(r.client_request_id),
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
  }));

  const settlementPayments: SettlementPayment[] = (settleRes.data || []).map((r) => ({
    projectId: String(r.project_id),
    memberId: String(r.member_id),
    confirmedBy: String(r.confirmed_by),
    confirmedAt: String(r.confirmed_at),
    confirmedNetMinor: Number(r.confirmed_net_minor),
  }));

  const handovers: TreasurerHandover[] = (handoversRes.data || []).map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    fromUserId: String(r.from_user_id),
    toUserId: String(r.to_user_id),
    reconciledBalanceMinor: Number(r.reconciled_balance_minor),
    reconciledAt: typeof r.reconciled_at === 'string' ? r.reconciled_at : null,
    fromConfirmedAt: typeof r.from_confirmed_at === 'string' ? r.from_confirmed_at : null,
    toConfirmedAt: typeof r.to_confirmed_at === 'string' ? r.to_confirmed_at : null,
    expiresAt: String(r.expires_at),
    status: r.status as TreasurerHandover['status'],
    createdAt: String(r.created_at),
  }));

  const backups: ProjectBackup[] = (backupsRes.data || []).map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
    label: String(r.label),
    payload: (r.payload || { expenses: [], fundTransactions: [], settlementPayments: [] }) as ProjectBackup['payload'],
  }));

  const reportLinks: ReportLink[] = (reportRes.data || []).map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    token: String(r.token),
    createdBy: String(r.created_by),
    revokedAt: typeof r.revoked_at === 'string' ? r.revoked_at : null,
    createdAt: String(r.created_at),
  }));

  const notifications: NotificationItem[] = (notifRes.data || []).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    projectId: typeof r.project_id === 'string' ? r.project_id : undefined,
    kind: r.kind as NotificationItem['kind'],
    title: String(r.title),
    body: String(r.body),
    targetScreen: typeof r.target_screen === 'string' ? r.target_screen : undefined,
    createdAt: String(r.created_at),
  }));

  const activityLogs: ActivityLog[] = (logsRes.data || []).map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    actorId: String(r.actor_id),
    actorName: String(r.actor_name),
    kind: r.kind as ActivityLog['kind'],
    action: String(r.action),
    objectLabel: String(r.object_label),
    createdAt: String(r.created_at),
  }));

  const feedbacks: FeedbackItem[] = (fbRes.data || []).map((r) => ({
    id: String(r.id),
    code: String(r.code),
    userId: String(r.user_id),
    userEmail: String(r.user_email),
    type: r.type as FeedbackItem['type'],
    body: String(r.body),
    attachments: Array.isArray(r.attachments) ? (r.attachments as string[]) : [],
    createdAt: String(r.created_at),
  }));

  return {
    users,
    projects,
    members,
    joinRequests,
    expenses,
    fundTransactions,
    settlementPayments,
    handovers,
    backups,
    reportLinks,
    notifications,
    activityLogs,
    feedbacks,
  };
}

export function captureSnapshotIds(data: SplitFunDbData): SnapshotIds {
  return {
    projects: new Set(Object.keys(data.projects)),
    members: new Set(data.members.map((m) => `${m.projectId}::${m.userId}`)),
    joinRequests: new Set(data.joinRequests.map((x) => x.id)),
    expenses: new Set(data.expenses.map((x) => x.id)),
    fundTransactions: new Set(data.fundTransactions.map((x) => x.id)),
    settlementPayments: new Set(data.settlementPayments.map((x) => `${x.projectId}::${x.memberId}`)),
    handovers: new Set(data.handovers.map((x) => x.id)),
    backups: new Set(data.backups.map((x) => x.id)),
    reportLinks: new Set(data.reportLinks.map((x) => x.id)),
    notifications: new Set(data.notifications.map((x) => x.id)),
    activityLogs: new Set(data.activityLogs.map((x) => x.id)),
    feedbacks: new Set(data.feedbacks.map((x) => x.id)),
  };
}

export async function syncSupabaseSnapshot(
  copy: SplitFunDbData,
  prevIds: SnapshotIds | null,
  env?: SupabaseEnvInput
): Promise<void> {
  const admin = getAdminClient(env);

  // 1. Upsert profiles
  const profileRows = Object.values(copy.users).map(profileToRow);
  if (profileRows.length > 0) {
    const { error } = await admin.from('profiles').upsert(profileRows, { onConflict: 'id' });
    if (error) console.error('Supabase profiles upsert error:', error.message);
  }

  // 2. Upsert projects (graceful fallback if initial_fund_minor migration hasn't run yet)
  const projectsList = Object.values(copy.projects);
  if (projectsList.length > 0) {
    const projectRows = projectsList.map((p) => projectToRow(p, true));
    const { error } = await admin.from('projects').upsert(projectRows, { onConflict: 'id' });
    if (error) {
      if (error.message?.includes('initial_fund_minor')) {
        const usesInitialFund = projectsList.some((p) => (p.initialFundMinor ?? 0) > 0);
        if (!usesInitialFund) {
          const fallbackRows = projectsList.map((p) => projectToRow(p, false));
          const { error: fallbackErr } = await admin
            .from('projects')
            .upsert(fallbackRows, { onConflict: 'id' });
          if (fallbackErr) {
            console.error('Supabase projects upsert error:', fallbackErr.message);
          }
        } else {
          throw new Error(
            'Cơ sở dữ liệu Supabase chưa có cột initial_fund_minor trong bảng projects. Hãy chạy lệnh SQL bổ sung cột initial_fund_minor trong Supabase SQL Editor rồi thử lại.'
          );
        }
      } else {
        console.error('Supabase projects upsert error:', error.message);
      }
    }
  }

  // 3. Upsert child tables in parallel
  const ops: Array<PromiseLike<unknown>> = [];

  if (copy.members.length > 0) {
    ops.push(
      admin.from('project_members').upsert(
        copy.members.map((m) => ({
          project_id: m.projectId,
          user_id: m.userId,
          role: m.role,
          status: m.status,
          joined_at: m.joinedAt,
          left_at: m.leftAt ?? null,
        })),
        { onConflict: 'project_id,user_id' }
      )
    );
  }

  if (copy.joinRequests.length > 0) {
    ops.push(
      admin.from('join_requests').upsert(
        copy.joinRequests.map((jr) => ({
          id: jr.id,
          project_id: jr.projectId,
          user_id: jr.userId,
          status: jr.status,
          reviewed_by: jr.reviewedBy ?? null,
          created_at: jr.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  if (copy.expenses.length > 0) {
    const expenseBaseRows = copy.expenses.map((e) => ({
      id: e.id,
      project_id: e.projectId,
      spent_on: e.spentOn,
      title: e.title,
      category: e.category,
      amount_minor: e.amountMinor,
      payer_id: e.payerId,
      participant_ids: e.participantIds,
      attachments: e.attachments,
      created_by: e.createdBy,
      locked_at: e.lockedAt,
      client_request_id: e.clientRequestId,
      created_at: e.createdAt,
      updated_at: e.updatedAt,
    }));

    ops.push(
      (async () => {
        const rowsWithCompanions = copy.expenses.map((e, idx) => ({
          ...expenseBaseRows[idx],
          companion_counts: e.companionCounts ?? {},
        }));
        const { error } = await admin
          .from('expenses')
          .upsert(rowsWithCompanions, { onConflict: 'id' });
        if (!error) return;

        if (error.message?.includes('companion_counts')) {
          const usesCompanions = copy.expenses.some(
            (e) => e.companionCounts && Object.keys(e.companionCounts).length > 0
          );
          if (!usesCompanions) {
            const { error: fallbackErr } = await admin
              .from('expenses')
              .upsert(expenseBaseRows, { onConflict: 'id' });
            if (fallbackErr) {
              console.error('Supabase expenses upsert error:', fallbackErr.message);
            }
            return;
          }
          throw new Error(
            'Cơ sở dữ liệu Supabase chưa có cột companion_counts trong bảng expenses. Hãy chạy lệnh SQL bổ sung cột companion_counts trong Supabase SQL Editor rồi thử lại.'
          );
        }
        console.error('Supabase expenses upsert error:', error.message);
      })()
    );
  }

  if (copy.fundTransactions.length > 0) {
    ops.push(
      admin.from('fund_transactions').upsert(
        copy.fundTransactions.map((f) => ({
          id: f.id,
          project_id: f.projectId,
          kind: f.kind,
          member_id: f.memberId,
          amount_minor: f.amountMinor,
          note: f.note,
          attachment_data_url: f.attachmentDataUrl ?? null,
          client_request_id: f.clientRequestId,
          created_by: f.createdBy,
          created_at: f.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  if (copy.settlementPayments.length > 0) {
    ops.push(
      admin.from('settlement_payments').upsert(
        copy.settlementPayments.map((s) => ({
          project_id: s.projectId,
          member_id: s.memberId,
          confirmed_by: s.confirmedBy,
          confirmed_at: s.confirmedAt,
          confirmed_net_minor: s.confirmedNetMinor,
        })),
        { onConflict: 'project_id,member_id' }
      )
    );
  }

  if (copy.handovers.length > 0) {
    ops.push(
      admin.from('treasurer_handovers').upsert(
        copy.handovers.map((h) => ({
          id: h.id,
          project_id: h.projectId,
          from_user_id: h.fromUserId,
          to_user_id: h.toUserId,
          reconciled_balance_minor: h.reconciledBalanceMinor,
          reconciled_at: h.reconciledAt,
          from_confirmed_at: h.fromConfirmedAt,
          to_confirmed_at: h.toConfirmedAt,
          expires_at: h.expiresAt,
          status: h.status,
          created_at: h.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  if (copy.backups.length > 0) {
    ops.push(
      admin.from('project_backups').upsert(
        copy.backups.map((b) => ({
          id: b.id,
          project_id: b.projectId,
          created_by: b.createdBy,
          label: b.label,
          payload: b.payload,
          created_at: b.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  if (copy.reportLinks.length > 0) {
    ops.push(
      admin.from('report_links').upsert(
        copy.reportLinks.map((rl) => ({
          id: rl.id,
          project_id: rl.projectId,
          token: rl.token,
          created_by: rl.createdBy,
          revoked_at: rl.revokedAt,
          created_at: rl.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  if (copy.notifications.length > 0) {
    ops.push(
      admin.from('notifications').upsert(
        copy.notifications.map((n) => ({
          id: n.id,
          user_id: n.userId,
          project_id: n.projectId ?? null,
          kind: n.kind,
          title: n.title,
          body: n.body,
          target_screen: n.targetScreen ?? null,
          created_at: n.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  if (copy.activityLogs.length > 0) {
    ops.push(
      admin.from('activity_logs').upsert(
        copy.activityLogs.map((l) => ({
          id: l.id,
          project_id: l.projectId,
          actor_id: l.actorId,
          actor_name: l.actorName,
          kind: l.kind,
          action: l.action,
          object_label: l.objectLabel,
          created_at: l.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  if (copy.feedbacks.length > 0) {
    ops.push(
      admin.from('feedbacks').upsert(
        copy.feedbacks.map((f) => ({
          id: f.id,
          code: f.code,
          user_id: f.userId,
          user_email: f.userEmail,
          type: f.type,
          body: f.body,
          attachments: f.attachments,
          created_at: f.createdAt,
        })),
        { onConflict: 'id' }
      )
    );
  }

  await Promise.all(ops);

  // 4. Delete removed rows compared to previous snapshot
  if (prevIds) {
    const delOps: Array<PromiseLike<unknown>> = [];
    const removedIds = (prev: Set<string>, curr: string[]) => {
      const currSet = new Set(curr);
      return [...prev].filter((id) => !currSet.has(id));
    };

    const delExpenses = removedIds(prevIds.expenses, copy.expenses.map((x) => x.id));
    if (delExpenses.length > 0) delOps.push(admin.from('expenses').delete().in('id', delExpenses));

    const delFund = removedIds(prevIds.fundTransactions, copy.fundTransactions.map((x) => x.id));
    if (delFund.length > 0) delOps.push(admin.from('fund_transactions').delete().in('id', delFund));

    const delNotif = removedIds(prevIds.notifications, copy.notifications.map((x) => x.id));
    if (delNotif.length > 0) delOps.push(admin.from('notifications').delete().in('id', delNotif));

    const delBackups = removedIds(prevIds.backups, copy.backups.map((x) => x.id));
    if (delBackups.length > 0) delOps.push(admin.from('project_backups').delete().in('id', delBackups));

    const delLogs = removedIds(prevIds.activityLogs, copy.activityLogs.map((x) => x.id));
    if (delLogs.length > 0) delOps.push(admin.from('activity_logs').delete().in('id', delLogs));

    const currSettleKeys = new Set(copy.settlementPayments.map((x) => `${x.projectId}::${x.memberId}`));
    for (const k of prevIds.settlementPayments) {
      if (!currSettleKeys.has(k)) {
        const [pid, mid] = k.split('::');
        delOps.push(
          admin.from('settlement_payments').delete().eq('project_id', pid).eq('member_id', mid)
        );
      }
    }

    const delProjects = removedIds(prevIds.projects, Object.keys(copy.projects));
    if (delProjects.length > 0) delOps.push(admin.from('projects').delete().in('id', delProjects));

    await Promise.all(delOps);
  }
}

let writeQueue: Promise<void> = Promise.resolve();
let lastSyncedSnapshot: string | null = null;
let lastSyncedIds: SnapshotIds | null = null;

export function markSupabaseLoadedSnapshot(data: SplitFunDbData) {
  lastSyncedSnapshot = JSON.stringify(data);
  lastSyncedIds = captureSnapshotIds(data);
}

export function enqueueSupabaseSync(data: SplitFunDbData, env?: SupabaseEnvInput): Promise<void> {
  const snapshot = JSON.stringify(data);
  if (snapshot === lastSyncedSnapshot) return writeQueue;
  const copy = JSON.parse(snapshot) as SplitFunDbData;

  writeQueue = writeQueue
    .then(async () => {
      await syncSupabaseSnapshot(copy, lastSyncedIds, env);
      markSupabaseLoadedSnapshot(copy);
    })
    .catch((err) => {
      console.error('Supabase sync error:', err);
    });

  return writeQueue;
}
