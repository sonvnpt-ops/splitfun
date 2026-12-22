import { Hono, type Context, type Next } from 'hono';
import { computeProjectFinances, normalizeCompanionCounts } from '../shared/finance';
import {
  isSafeDateString,
  isSafeImageDataUrl,
  isSafeNonNegativeAmount,
  isSafeOAuthUrl,
  isSafePositiveAmount,
  MAX_COMPANIONS_PER_MEMBER,
} from '../shared/validation';
import {
  exchangeSupabaseOAuth,
  getSupabaseEnabledProviders,
  getSupabaseOAuthUrl,
  isSupabaseEnabled,
  requestSupabaseOtp,
  signInWithSupabaseEmail,
  signOutSupabaseUser,
  signUpWithSupabaseEmail,
  verifySupabaseBearerToken,
  verifySupabaseOtp,
  type SplitFunDbData,
  type SupabaseEnvInput,
} from './supabaseStore';
import type {
  ActivityLog,
  AuthProvider,
  Currency,
  ErrorCode,
  Expense,
  FeedbackItem,
  FeedbackType,
  FundKind,
  FundTransaction,
  JoinRequest,
  NotificationItem,
  Project,
  ProjectBackup,
  ProjectCardDTO,
  ProjectDetailDTO,
  ProjectStatus,
  ReportLink,
  TreasurerHandover,
  UserProfile,
} from '../shared/types';

export const DEFAULT_CATEGORIES = [
  'Di chuyển',
  'Ăn uống',
  'Lưu trú',
  'Vui chơi/tham quan',
  'Mua sắm',
  'Chi phí khác',
];

export interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
  lastActiveAt: string;
}

export interface OtpChallenge {
  email: string;
  code: string;
  purpose: 'register' | 'forgot' | 'unlock';
  attempts?: number;
  pendingUser?: {
    displayName: string;
    passwordHash: string;
  };
  expiresAt: string;
}

export interface DatabaseSchema extends SplitFunDbData {
  sessions: Record<string, SessionRecord>;
  otps: Record<string, OtpChallenge>;
}

export interface BroadcastPayload {
  projectId?: string;
  scope: 'project' | 'expenses' | 'fund' | 'settlement' | 'members' | 'notifications';
  actorId: string;
  recipientUserIds?: string[];
}

export interface ApiHostBindings {
  env: SupabaseEnvInput;
  getDb: () => Promise<DatabaseSchema>;
  persistDb: (db: DatabaseSchema) => Promise<void>;
  broadcastEvent?: (payload: BroadcastPayload) => void;
}

type AppVariables = {
  user: UserProfile;
  db: DatabaseSchema;
};

const PBKDF2_ITERATIONS = 100_000;
const MAX_OTP_ATTEMPTS = 5;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function isProductionRuntime(): boolean {
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';
}

function generateOtpCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

async function legacyHashPasswordSha256(pw: string): Promise<string> {
  const bytes = new TextEncoder().encode(pw + '_splitfun_salt');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return toHex(new Uint8Array(digest));
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pw),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

async function verifyPassword(pw: string, storedHash?: string): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (!storedHash) return { ok: false, needsRehash: false };
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return { ok: false, needsRehash: false };
    const iterations = Number(parts[1]);
    const salt = fromHex(parts[2]);
    const expectedHex = parts[3];
    if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 500_000 || !salt || !expectedHex) {
      return { ok: false, needsRehash: false };
    }
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pw),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      key,
      256
    );
    const derivedHex = toHex(new Uint8Array(bits));
    return { ok: timingSafeEqualStr(derivedHex, expectedHex), needsRehash: iterations < PBKDF2_ITERATIONS };
  }
  const legacy = await legacyHashPasswordSha256(pw);
  return { ok: timingSafeEqualStr(legacy, storedHash), needsRehash: true };
}

function randomHex(byteCount = 16): string {
  const arr = new Uint8Array(byteCount);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

function sanitizeUser(u: UserProfile) {
  const { passwordHash: _pw, ...rest } = u;
  return rest;
}

function resolveSafeOAuthBaseOrigin(reqUrl: URL, configuredAppUrl?: string): string {
  const cleanConfigured = configuredAppUrl?.trim().replace(/\/$/, '');
  if (cleanConfigured && isSafeOAuthUrl(cleanConfigured)) {
    try {
      const cfg = new URL(cleanConfigured);
      if (reqUrl.origin === cfg.origin) return cfg.origin;
      if (
        (reqUrl.hostname === 'localhost' || reqUrl.hostname === '127.0.0.1') &&
        reqUrl.protocol === 'http:'
      ) {
        return reqUrl.origin;
      }
      // Allow same-account Cloudflare Workers preview subdomains (e.g. abc-splitfun.<acct>.workers.dev)
      const cfgParts = cfg.hostname.split('.');
      const reqParts = reqUrl.hostname.split('.');
      if (
        reqUrl.protocol === 'https:' &&
        cfg.hostname.endsWith('.workers.dev') &&
        reqUrl.hostname.endsWith('.workers.dev') &&
        cfgParts.length >= 3 &&
        reqParts.length >= 3 &&
        cfgParts.slice(-3).join('.') === reqParts.slice(-3).join('.')
      ) {
        return reqUrl.origin;
      }
      return cfg.origin;
    } catch {
      return cleanConfigured;
    }
  }
  if (isSafeOAuthUrl(reqUrl.origin)) {
    return reqUrl.origin;
  }
  throw new Error('Không xác định được địa chỉ callback OAuth hợp lệ');
}

function validateAttachmentsList(
  attachments: unknown
): attachments is NonNullable<Expense['attachments']> {
  if (!Array.isArray(attachments)) return false;
  if (attachments.length > 3) return false;
  for (const item of attachments) {
    if (!item || typeof item !== 'object') return false;
    const rec = item as Record<string, unknown>;
    if (!isSafeImageDataUrl(rec.dataUrl)) return false;
    if (rec.thumbUrl !== undefined && rec.thumbUrl !== null && !isSafeImageDataUrl(rec.thumbUrl)) {
      return false;
    }
  }
  return true;
}

function emitProjectEvent(
  c: Context<AppEnv>,
  db: DatabaseSchema,
  projectId: string,
  scope: BroadcastPayload['scope'],
  actorId: string,
  extraRecipientIds: string[] = []
) {
  const recipients = new Set<string>(extraRecipientIds);
  for (const m of db.members) {
    if (m.projectId === projectId) recipients.add(m.userId);
  }
  c.env.broadcastEvent?.({
    projectId,
    scope,
    actorId,
    recipientUserIds: Array.from(recipients),
  });
}

function jsonError(
  c: Context,
  status: 400 | 401 | 403 | 404 | 409 | 423 | 429 | 500 | 503,
  code: ErrorCode,
  message: string,
  extra?: Record<string, unknown>
) {
  return c.json({ error: code, message, ...extra }, status);
}

function cleanupExpiredRecords(db: DatabaseSchema) {
  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 86400_000;
  const ninetyDaysMs = 90 * 86400_000;
  const sevenDaysMs = 7 * 86400_000;

  db.notifications = db.notifications.filter(
    (n) => nowMs - new Date(n.createdAt).getTime() <= thirtyDaysMs
  );
  db.activityLogs = db.activityLogs.filter(
    (l) => nowMs - new Date(l.createdAt).getTime() <= ninetyDaysMs
  );

  for (const h of db.handovers) {
    if (h.status === 'pending' && new Date(h.expiresAt).getTime() < nowMs) {
      h.status = 'expired';
    }
  }

  for (const [pid, proj] of Object.entries(db.projects)) {
    if (proj.deleteRequestedAt && nowMs - new Date(proj.deleteRequestedAt).getTime() > sevenDaysMs) {
      delete db.projects[pid];
      db.members = db.members.filter((m) => m.projectId !== pid);
      db.expenses = db.expenses.filter((e) => e.projectId !== pid);
      db.fundTransactions = db.fundTransactions.filter((f) => f.projectId !== pid);
      db.settlementPayments = db.settlementPayments.filter((s) => s.projectId !== pid);
      db.backups = db.backups.filter((b) => b.projectId !== pid);
    }
  }
}

function addLog(
  db: DatabaseSchema,
  projectId: string,
  actor: UserProfile,
  kind: ActivityLog['kind'],
  action: string,
  objectLabel: string
) {
  db.activityLogs.push({
    id: 'log-' + crypto.randomUUID(),
    projectId,
    actorId: actor.id,
    actorName: actor.displayName,
    kind,
    action,
    objectLabel,
    createdAt: new Date().toISOString(),
  });
}

function addNotification(
  db: DatabaseSchema,
  userId: string,
  kind: NotificationItem['kind'],
  title: string,
  body: string,
  projectId?: string,
  targetScreen?: string
) {
  db.notifications.push({
    id: 'notif-' + crypto.randomUUID(),
    userId,
    projectId,
    kind,
    title,
    body,
    targetScreen,
    createdAt: new Date().toISOString(),
  });
}

function buildProjectDetail(db: DatabaseSchema, projectId: string, viewerId: string): ProjectDetailDTO | null {
  const project = db.projects[projectId];
  if (!project) return null;

  const projectMembers = db.members.filter((m) => m.projectId === projectId);
  const viewerMembership = projectMembers.find((m) => m.userId === viewerId);
  if (!viewerMembership) return null;

  const isTreasurer = project.treasurerId === viewerId;
  const isOwner = viewerMembership.role === 'owner';
  const isActiveMember = viewerMembership.status === 'active';
  const canViewFullFinance = isActiveMember && (isOwner || isTreasurer);

  const allExpenses = db.expenses
    .filter((e) => e.projectId === projectId)
    .sort((a, b) => (b.spentOn + b.createdAt).localeCompare(a.spentOn + a.createdAt));

  const allFundTx = db.fundTransactions
    .filter((f) => f.projectId === projectId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const projectSettlements = db.settlementPayments.filter((s) => s.projectId === projectId);

  const { summary, balances, categoryBreakdown } = computeProjectFinances({
    project,
    members: projectMembers,
    usersById: db.users,
    expenses: allExpenses,
    fundTransactions: allFundTx,
    settlementPayments: projectSettlements,
  });

  const visibleExpenses = canViewFullFinance
    ? allExpenses
    : viewerMembership.role === 'admin' && !isTreasurer
    ? []
    : allExpenses.filter((e) => e.payerId === viewerId || e.participantIds.includes(viewerId));

  const visibleFundTx = canViewFullFinance
    ? allFundTx
    : viewerMembership.role === 'admin' && !isTreasurer
    ? []
    : allFundTx.filter((f) => f.memberId === viewerId);

  const visibleBalances = canViewFullFinance
    ? balances
    : viewerMembership.role === 'admin' && !isTreasurer
    ? []
    : balances.filter((b) => b.userId === viewerId);

  const visibleLogs =
    isOwner || isTreasurer
      ? db.activityLogs
          .filter((l) => l.projectId === projectId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      : [];

  const visibleBackups = isOwner
    ? db.backups
        .filter((b) => b.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : [];

  const activeHandover =
    db.handovers.find((h) => h.projectId === projectId && h.status === 'pending') ?? null;

  const visibleJoinRequests =
    isActiveMember && (isOwner || viewerMembership.role === 'admin')
      ? db.joinRequests
          .filter((jr) => jr.projectId === projectId && jr.status === 'pending')
          .map((jr) => {
            const u = db.users[jr.userId];
            return {
              ...jr,
              displayName: u?.deletedAt ? 'Thành viên đã xóa tài khoản' : u?.displayName ?? 'Thành viên',
              email: u?.deletedAt ? '' : u?.email ?? '',
              avatarUrl: u?.deletedAt ? null : u?.avatarUrl ?? null,
            };
          })
      : [];

  const visibleReportLinks =
    isOwner || isTreasurer
      ? db.reportLinks.filter((rl) => rl.projectId === projectId && !rl.revokedAt)
      : [];

  const membersDto = projectMembers.map((m) => {
    const u = db.users[m.userId];
    return {
      ...m,
      displayName: u?.deletedAt ? 'Thành viên đã xóa tài khoản' : u?.displayName ?? 'Thành viên',
      email: u?.deletedAt ? '' : u?.email ?? '',
      avatarUrl: u?.deletedAt ? null : u?.avatarUrl ?? null,
      hasQr: Boolean(u?.qrDataUrl),
      qrUpdatedAt: u?.qrUpdatedAt ?? null,
      deletedAt: u?.deletedAt ?? null,
    };
  });

  return {
    project,
    members: membersDto,
    joinRequests: visibleJoinRequests,
    expenses: visibleExpenses,
    fundTransactions: visibleFundTx,
    settlementPayments: projectSettlements,
    handover: activeHandover,
    backups: visibleBackups,
    reportLinks: visibleReportLinks,
    activityLogs: visibleLogs,
    summary,
    balances: visibleBalances,
    categoryBreakdown: canViewFullFinance ? categoryBreakdown : [],
    myRole: viewerMembership.role,
    myStatus: viewerMembership.status,
    isTreasurer,
    canViewFullFinance,
  };
}

export async function resolveAuthUserFromToken(
  token: string,
  bindings: ApiHostBindings
): Promise<{ user: UserProfile; db: DatabaseSchema } | null> {
  if (!token) return null;
  const db = await bindings.getDb();
  if (isSupabaseEnabled(bindings.env)) {
    const user = await verifySupabaseBearerToken(token, db.users, bindings.env);
    if (!user) return null;
    return { user, db };
  }
  const sess = db.sessions[token];
  if (!sess) return null;
  if (Date.now() - new Date(sess.lastActiveAt).getTime() > 30 * 86400_000) {
    delete db.sessions[token];
    await bindings.persistDb(db);
    return null;
  }
  sess.lastActiveAt = new Date().toISOString();
  const user = db.users[sess.userId] ?? null;
  if (!user || user.deletedAt) {
    delete db.sessions[token];
    await bindings.persistDb(db);
    return null;
  }
  return { user, db };
}

type AppEnv = { Bindings: ApiHostBindings; Variables: AppVariables };

export const apiApp = new Hono<AppEnv>();

apiApp.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(), microphone=()');
  if (!c.res.headers.has('Cache-Control')) {
    c.header('Cache-Control', 'no-store');
  }
});

apiApp.onError((err, c) => {
  console.error('API unhandled error:', err);
  return jsonError(c, 500, 'INVALID_INPUT', 'Đã có lỗi xảy ra trên máy chủ');
});

async function requireAuthMiddleware<P extends string>(
  c: Context<AppEnv, P>,
  next: Next
) {
  try {
    const auth = c.req.header('authorization') || '';
    if (!auth.startsWith('Bearer ')) {
      return jsonError(c, 401, 'NOT_AUTHORIZED', 'Vui lòng đăng nhập');
    }
    const token = auth.slice(7).trim();
    const resolved = await resolveAuthUserFromToken(token, c.env);
    if (!resolved) {
      return jsonError(c, 401, 'NOT_AUTHORIZED', 'Vui lòng đăng nhập');
    }
    c.set('user', resolved.user);
    c.set('db', resolved.db);
    await next();
  } catch (err) {
    console.error('Auth/DB middleware error:', err);
    return jsonError(
      c,
      503,
      'INVALID_INPUT',
      err instanceof Error
        ? err.message
        : 'Không thể kết nối cơ sở dữ liệu. Hãy kiểm tra cấu hình và migration Supabase.'
    );
  }
}

// -------- AUTH ROUTES --------
apiApp.get('/api/auth/config', async (c) => {
  const supabaseEnabled = isSupabaseEnabled(c.env.env);
  if (!supabaseEnabled) {
    return c.json({
      supabaseEnabled: false,
      providers: { email: true, google: true, facebook: true },
    });
  }
  const providers = await getSupabaseEnabledProviders(c.env.env);
  return c.json({
    supabaseEnabled: true,
    providers: {
      email: providers.email,
      google: providers.google,
      facebook: providers.facebook,
    },
    ...(providers.error ? { configError: providers.error } : {}),
  });
});

apiApp.post('/api/auth/quick-demo', async (c) => {
  if (isSupabaseEnabled(c.env.env) || isProductionRuntime()) {
    return jsonError(
      c,
      403,
      'NOT_AUTHORIZED',
      'Đăng nhập mẫu bị tắt khi đang chạy môi trường thực tế hoặc kết nối Supabase Auth.'
    );
  }
  const db = await c.env.getDb();
  const { userId } = (await c.req.json()) as { userId: string };
  const user = db.users[userId];
  if (!user || user.deletedAt) {
    return jsonError(c, 404, 'INVALID_CREDENTIALS', 'Tài khoản không tồn tại');
  }
  const token = crypto.randomUUID();
  const now = new Date().toISOString();
  db.sessions[token] = { token, userId: user.id, createdAt: now, lastActiveAt: now };
  await c.env.persistDb(db);
  return c.json({ token, user: sanitizeUser(user) });
});

apiApp.post('/api/auth/oauth-url', async (c) => {
  if (!isSupabaseEnabled(c.env.env)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Supabase Auth chưa được cấu hình');
  }
  const { provider } = (await c.req.json()) as { provider: 'google' | 'facebook' };
  if (provider !== 'google' && provider !== 'facebook') {
    return jsonError(c, 400, 'INVALID_INPUT', 'Phương thức OAuth không hợp lệ');
  }
  try {
    const reqUrl = new URL(c.req.url);
    const baseOrigin = resolveSafeOAuthBaseOrigin(reqUrl, c.env.env.APP_URL);
    const redirectTo = `${baseOrigin}/api/auth/oauth-callback`;
    const url = await getSupabaseOAuthUrl(provider, redirectTo, c.env.env);
    return c.json({ url });
  } catch (err) {
    return jsonError(
      c,
      400,
      'INVALID_INPUT',
      err instanceof Error ? err.message : 'Không khởi tạo được OAuth'
    );
  }
});

const oauthCallbackHtml = `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><title>Đang hoàn tất đăng nhập...</title></head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#EFFBF8;color:#0F2537;">
<p>Đang hoàn tất đăng nhập SplitFun...</p>
<script>
(function() {
  var search = new URLSearchParams(window.location.search);
  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  var accessToken = hash.get('access_token') || search.get('access_token') || '';
  var code = search.get('code') || '';
  var error = search.get('error_description') || hash.get('error_description') || search.get('error') || '';
  if (window.opener && window.opener !== window) {
    window.opener.postMessage({ type: 'splitfun-oauth', accessToken: accessToken, code: code, error: error }, window.location.origin);
    window.close();
  } else {
    window.location.replace('/');
  }
})();
</script>
</body>
</html>`;

apiApp.get('/api/auth/oauth-callback', (c) => c.html(oauthCallbackHtml));
apiApp.get('/api/auth/oauth-callback/', (c) => c.html(oauthCallbackHtml));

apiApp.post('/api/auth/oauth-exchange', async (c) => {
  if (!isSupabaseEnabled(c.env.env)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Supabase Auth chưa được cấu hình');
  }
  const { accessToken, code } = (await c.req.json()) as { accessToken?: string; code?: string };
  try {
    const db = await c.env.getDb();
    const result = await exchangeSupabaseOAuth({ accessToken, code }, db.users, c.env.env);
    await c.env.persistDb(db);
    return c.json({ token: result.token, user: sanitizeUser(result.user) });
  } catch (err) {
    return jsonError(
      c,
      401,
      'INVALID_CREDENTIALS',
      err instanceof Error ? err.message : 'Đăng nhập OAuth thất bại'
    );
  }
});

apiApp.post('/api/auth/oauth', async (c) => {
  if (isSupabaseEnabled(c.env.env) || isProductionRuntime()) {
    return jsonError(
      c,
      403,
      'NOT_AUTHORIZED',
      'Vui lòng dùng luồng OAuth qua /api/auth/oauth-url khi kết nối Supabase'
    );
  }
  const db = await c.env.getDb();
  const { provider, email, displayName } = (await c.req.json()) as {
    provider: AuthProvider;
    email?: string;
    displayName?: string;
  };
  if (provider !== 'google' && provider !== 'facebook') {
    return jsonError(c, 400, 'INVALID_INPUT', 'Phương thức OAuth không hợp lệ');
  }
  const normalizedEmail = (email || `${provider}.user@splitfun.vn`).toLowerCase().trim();
  let user = Object.values(db.users).find((u) => u.email.toLowerCase() === normalizedEmail);
  if (user && user.provider !== provider) {
    return jsonError(
      c,
      409,
      'AUTH_PROVIDER_MISMATCH',
      `Email này đã đăng ký bằng phương thức ${user.provider.toUpperCase()}.`
    );
  }
  if (!user) {
    const id = 'u-' + crypto.randomUUID().slice(0, 8);
    user = {
      id,
      displayName: displayName?.trim() || normalizedEmail.split('@')[0],
      email: normalizedEmail,
      provider,
      locale: 'vi',
      theme: 'system',
      isAdmin: false,
      failedAttempts: 0,
      createdAt: new Date().toISOString(),
    };
    db.users[id] = user;
  }
  const token = crypto.randomUUID();
  const now = new Date().toISOString();
  db.sessions[token] = { token, userId: user.id, createdAt: now, lastActiveAt: now };
  await c.env.persistDb(db);
  return c.json({ token, user: sanitizeUser(user) });
});

apiApp.post('/api/auth/login', async (c) => {
  const { email, password } = (await c.req.json()) as { email: string; password: string };
  const norm = (email || '').toLowerCase().trim();

  if (isSupabaseEnabled(c.env.env)) {
    try {
      const db = await c.env.getDb();
      const result = await signInWithSupabaseEmail(norm, password || '', db.users, c.env.env);
      await c.env.persistDb(db);
      return c.json({ token: result.token, user: sanitizeUser(result.user) });
    } catch (err) {
      return jsonError(
        c,
        401,
        'INVALID_CREDENTIALS',
        err instanceof Error ? err.message : 'Email hoặc mật khẩu không đúng'
      );
    }
  }

  const db = await c.env.getDb();
  const user = Object.values(db.users).find((u) => u.email.toLowerCase() === norm && !u.deletedAt);
  if (!user) return jsonError(c, 401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
  if (user.provider !== 'email') {
    return jsonError(
      c,
      400,
      'AUTH_PROVIDER_MISMATCH',
      `Tài khoản dùng đăng nhập ${user.provider.toUpperCase()}.`
    );
  }
  if (user.failedAttempts >= 10) {
    return jsonError(
      c,
      423,
      'ACCOUNT_LOCKED',
      'Tài khoản đã bị khóa sau 10 lần nhập sai. Vui lòng mở khóa bằng OTP email.'
    );
  }
  const pwCheck = await verifyPassword(password || '', user.passwordHash);
  if (!pwCheck.ok) {
    user.failedAttempts += 1;
    await c.env.persistDb(db);
    if (user.failedAttempts >= 10) {
      return jsonError(
        c,
        423,
        'ACCOUNT_LOCKED',
        'Tài khoản đã bị khóa sau 10 lần nhập sai. Vui lòng mở khóa bằng OTP email.'
      );
    }
    return jsonError(
      c,
      401,
      'INVALID_CREDENTIALS',
      `Email hoặc mật khẩu không đúng (còn ${10 - user.failedAttempts} lần thử)`
    );
  }
  if (pwCheck.needsRehash) {
    user.passwordHash = await hashPassword(password || '');
  }
  user.failedAttempts = 0;
  const token = crypto.randomUUID();
  const now = new Date().toISOString();
  db.sessions[token] = { token, userId: user.id, createdAt: now, lastActiveAt: now };
  await c.env.persistDb(db);
  return c.json({ token, user: sanitizeUser(user) });
});

apiApp.post('/api/auth/register', async (c) => {
  const { email, password, displayName } = (await c.req.json()) as {
    email: string;
    password: string;
    displayName: string;
  };
  const norm = (email || '').toLowerCase().trim();
  if (!norm || !norm.includes('@')) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Email không hợp lệ');
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password || '')) {
    return jsonError(
      c,
      400,
      'INVALID_INPUT',
      'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số'
    );
  }

  if (isSupabaseEnabled(c.env.env)) {
    try {
      const db = await c.env.getDb();
      const result = await signUpWithSupabaseEmail(
        norm,
        password,
        displayName?.trim() || norm.split('@')[0],
        db.users,
        c.env.env
      );
      await c.env.persistDb(db);
      if (result.token && result.user) {
        return c.json({ ok: true, token: result.token, user: sanitizeUser(result.user) });
      }
      return c.json({ ok: true, emailSent: true });
    } catch (err) {
      return jsonError(
        c,
        400,
        'INVALID_INPUT',
        err instanceof Error ? err.message : 'Không thể đăng ký tài khoản'
      );
    }
  }

  const db = await c.env.getDb();
  if (Object.values(db.users).some((u) => u.email.toLowerCase() === norm && !u.deletedAt)) {
    return jsonError(c, 409, 'INVALID_INPUT', 'Email đã tồn tại');
  }
  const code = generateOtpCode();
  db.otps[norm] = {
    email: norm,
    code,
    purpose: 'register',
    attempts: 0,
    pendingUser: {
      displayName: (displayName?.trim() || norm.split('@')[0]).slice(0, 80),
      passwordHash: await hashPassword(password),
    },
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  };
  await c.env.persistDb(db);
  return c.json(isProductionRuntime() ? { ok: true } : { ok: true, demoOtp: code });
});

apiApp.post('/api/auth/request-otp', async (c) => {
  const { email, purpose } = (await c.req.json()) as {
    email: string;
    purpose: 'forgot' | 'unlock';
  };
  const norm = (email || '').toLowerCase().trim();

  if (isSupabaseEnabled(c.env.env)) {
    try {
      await requestSupabaseOtp(norm, purpose || 'forgot', c.env.env);
      return c.json({ ok: true, emailSent: true });
    } catch (err) {
      return jsonError(
        c,
        400,
        'INVALID_INPUT',
        err instanceof Error ? err.message : 'Không thể gửi email xác thực'
      );
    }
  }

  const db = await c.env.getDb();
  const user = Object.values(db.users).find((u) => u.email.toLowerCase() === norm && !u.deletedAt);
  if (!user) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy tài khoản với email này');
  const code = generateOtpCode();
  db.otps[norm] = {
    email: norm,
    code,
    purpose: purpose || 'forgot',
    attempts: 0,
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  };
  await c.env.persistDb(db);
  return c.json(isProductionRuntime() ? { ok: true } : { ok: true, demoOtp: code });
});

apiApp.post('/api/auth/verify-otp', async (c) => {
  const { email, code, newPassword } = (await c.req.json()) as {
    email: string;
    code: string;
    newPassword?: string;
  };
  const norm = (email || '').toLowerCase().trim();

  if (isSupabaseEnabled(c.env.env)) {
    if (newPassword && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(newPassword)) {
      return jsonError(
        c,
        400,
        'INVALID_INPUT',
        'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số'
      );
    }
    try {
      const db = await c.env.getDb();
      const result = await verifySupabaseOtp(norm, code, db.users, newPassword, c.env.env);
      await c.env.persistDb(db);
      return c.json({ token: result.token, user: sanitizeUser(result.user) });
    } catch (err) {
      return jsonError(
        c,
        400,
        'INVALID_OTP',
        err instanceof Error ? err.message : 'Mã OTP không đúng hoặc đã hết hạn'
      );
    }
  }

  const db = await c.env.getDb();
  const otp = db.otps[norm];
  if (!otp || new Date(otp.expiresAt).getTime() < Date.now()) {
    if (otp) {
      delete db.otps[norm];
      await c.env.persistDb(db);
    }
    return jsonError(c, 400, 'INVALID_OTP', 'Mã OTP không đúng hoặc đã hết hạn');
  }
  const submittedCode = typeof code === 'string' ? code.trim() : '';
  if (!timingSafeEqualStr(otp.code, submittedCode)) {
    otp.attempts = (otp.attempts ?? 0) + 1;
    if (otp.attempts >= MAX_OTP_ATTEMPTS) {
      delete db.otps[norm];
      await c.env.persistDb(db);
      return jsonError(
        c,
        429,
        'INVALID_OTP',
        'Bạn đã nhập sai OTP quá 5 lần. Vui lòng yêu cầu mã mới.'
      );
    }
    await c.env.persistDb(db);
    return jsonError(c, 400, 'INVALID_OTP', 'Mã OTP không đúng hoặc đã hết hạn');
  }
  let user: UserProfile | undefined;
  if (otp.purpose === 'register' && otp.pendingUser) {
    const id = 'u-' + crypto.randomUUID().slice(0, 8);
    user = {
      id,
      displayName: otp.pendingUser.displayName,
      email: norm,
      provider: 'email',
      passwordHash: otp.pendingUser.passwordHash,
      locale: 'vi',
      theme: 'system',
      isAdmin: false,
      failedAttempts: 0,
      createdAt: new Date().toISOString(),
    };
    db.users[id] = user;
  } else {
    user = Object.values(db.users).find((u) => u.email.toLowerCase() === norm && !u.deletedAt);
    if (!user) return jsonError(c, 404, 'INVALID_INPUT', 'Tài khoản không tồn tại');
    user.failedAttempts = 0;
    user.lockedUntil = null;
    if (newPassword) {
      if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(newPassword)) {
        return jsonError(
          c,
          400,
          'INVALID_INPUT',
          'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số'
        );
      }
      user.passwordHash = await hashPassword(newPassword);
    }
  }
  delete db.otps[norm];
  const token = crypto.randomUUID();
  const now = new Date().toISOString();
  db.sessions[token] = { token, userId: user.id, createdAt: now, lastActiveAt: now };
  await c.env.persistDb(db);
  return c.json({ token, user: sanitizeUser(user) });
});

apiApp.get('/api/auth/me', requireAuthMiddleware, (c) => {
  const user = c.get('user');
  return c.json({ user: sanitizeUser(user) });
});

apiApp.post('/api/auth/logout', requireAuthMiddleware, async (c) => {
  const token = (c.req.header('authorization') || '').slice(7).trim();
  if (isSupabaseEnabled(c.env.env)) {
    await signOutSupabaseUser(token, 'local', c.env.env);
    return c.json({ ok: true });
  }
  const db = c.get('db');
  delete db.sessions[token];
  await c.env.persistDb(db);
  return c.json({ ok: true });
});

apiApp.post('/api/auth/logout-all', requireAuthMiddleware, async (c) => {
  const token = (c.req.header('authorization') || '').slice(7).trim();
  if (isSupabaseEnabled(c.env.env)) {
    await signOutSupabaseUser(token, 'global', c.env.env);
    return c.json({ ok: true });
  }
  const db = c.get('db');
  const user = c.get('user');
  for (const [tk, s] of Object.entries(db.sessions)) {
    if (s.userId === user.id) delete db.sessions[tk];
  }
  await c.env.persistDb(db);
  return c.json({ ok: true });
});

// -------- PROFILE & ACCOUNT --------
apiApp.patch('/api/profile', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const { locale, theme } = (await c.req.json()) as {
    locale?: 'vi' | 'en';
    theme?: 'system' | 'light' | 'dark';
  };
  if (locale === 'vi' || locale === 'en') user.locale = locale;
  if (theme === 'system' || theme === 'light' || theme === 'dark') user.theme = theme;
  await c.env.persistDb(db);
  return c.json({ user: sanitizeUser(user) });
});

apiApp.put('/api/profile/qr', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const { qrDataUrl } = (await c.req.json()) as { qrDataUrl: string | null };
  if (qrDataUrl !== null && qrDataUrl !== undefined && qrDataUrl !== '') {
    if (typeof qrDataUrl === 'string' && qrDataUrl.length > 7_000_000) {
      return jsonError(c, 400, 'FILE_TOO_LARGE', 'Ảnh QR vượt quá 5 MB');
    }
    if (!isSafeImageDataUrl(qrDataUrl)) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Định dạng ảnh QR không hợp lệ (chỉ hỗ trợ PNG/JPEG/WEBP)');
    }
  }
  user.qrDataUrl = qrDataUrl || null;
  user.qrUpdatedAt = qrDataUrl ? new Date().toISOString() : null;

  if (qrDataUrl) {
    for (const proj of Object.values(db.projects)) {
      if (proj.deleteRequestedAt) continue;
      const projMembers = db.members.filter((m) => m.projectId === proj.id);
      if (!projMembers.some((m) => m.userId === user.id && m.status === 'active')) continue;
      const { balances } = computeProjectFinances({
        project: proj,
        members: projMembers,
        usersById: db.users,
        expenses: db.expenses.filter((e) => e.projectId === proj.id),
        fundTransactions: db.fundTransactions.filter((f) => f.projectId === proj.id),
        settlementPayments: db.settlementPayments.filter((s) => s.projectId === proj.id),
      });
      const myBal = balances.find((b) => b.userId === user.id);
      if (myBal && (myBal.isTreasurer || myBal.netFinalMinor > 0)) {
        for (const b of balances) {
          if (b.userId !== user.id && b.isActive && b.status !== 'settled' && b.netFinalMinor < 0) {
            addNotification(
              db,
              b.userId,
              'qr_updated',
              `${user.displayName} vừa cập nhật QR nhận tiền`,
              `Hãy kiểm tra lại thông tin tài khoản trước khi chuyển khoản trong ${proj.name}.`,
              proj.id,
              'settlement'
            );
          }
        }
      }
    }
  }

  await c.env.persistDb(db);
  return c.json({ user: sanitizeUser(user) });
});

apiApp.get('/api/profile/delete-eligibility', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const activeMemberships = db.members.filter(
    (m) => m.userId === user.id && m.status === 'active' && db.projects[m.projectId]
  );
  const isOwnerOrTreasurer = Object.values(db.projects).some(
    (p) => p.ownerId === user.id || p.treasurerId === user.id
  );
  let hasObligations = false;
  for (const m of activeMemberships) {
    const proj = db.projects[m.projectId];
    if (!proj) continue;
    const { balances } = computeProjectFinances({
      project: proj,
      members: db.members.filter((pm) => pm.projectId === proj.id),
      usersById: db.users,
      expenses: db.expenses.filter((e) => e.projectId === proj.id),
      fundTransactions: db.fundTransactions.filter((f) => f.projectId === proj.id),
      settlementPayments: db.settlementPayments.filter((s) => s.projectId === proj.id),
    });
    const b = balances.find((x) => x.userId === user.id);
    if (b && b.netFinalMinor !== 0 && b.status !== 'settled') hasObligations = true;
  }

  return c.json({
    leftAllProjects: activeMemberships.length === 0,
    settledAllObligations: !hasObligations,
    notOwnerOrTreasurer: !isOwnerOrTreasurer,
    canDelete: activeMemberships.length === 0 && !hasObligations && !isOwnerOrTreasurer,
  });
});

apiApp.post('/api/profile/delete', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const activeMemberships = db.members.filter(
    (m) => m.userId === user.id && m.status === 'active' && db.projects[m.projectId]
  );
  const isOwnerOrTreasurer = Object.values(db.projects).some(
    (p) => p.ownerId === user.id || p.treasurerId === user.id
  );
  if (activeMemberships.length > 0 || isOwnerOrTreasurer) {
    return jsonError(
      c,
      400,
      'ACCOUNT_DELETE_BLOCKED',
      'Cần rời tất cả dự án và bàn giao quyền Chủ dự án / Thủ quỹ trước khi xóa tài khoản.'
    );
  }
  user.displayName = 'Thành viên đã xóa tài khoản';
  user.email = `deleted-${user.id}@anonymized.local`;
  user.avatarUrl = undefined;
  user.qrDataUrl = null;
  user.deletedAt = new Date().toISOString();
  for (const [tk, s] of Object.entries(db.sessions)) {
    if (s.userId === user.id) delete db.sessions[tk];
  }
  await c.env.persistDb(db);
  return c.json({ ok: true });
});

// -------- PROJECTS --------
apiApp.get('/api/projects', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  cleanupExpiredRecords(db);
  const user = c.get('user');
  const myMemberships = db.members.filter((m) => m.userId === user.id);
  const result: ProjectCardDTO[] = [];

  for (const m of myMemberships) {
    const proj = db.projects[m.projectId];
    if (!proj) continue;
    const projMembers = db.members.filter((x) => x.projectId === proj.id && x.status === 'active');
    const totalExpenseMinor = db.expenses
      .filter((e) => e.projectId === proj.id)
      .reduce((sum, e) => sum + e.amountMinor, 0);

    result.push({
      project: proj,
      memberCount: projMembers.length,
      totalExpenseMinor,
      myRole: m.role,
      isTreasurer: proj.treasurerId === user.id,
    });
  }
  result.sort((a, b) => b.project.updatedAt.localeCompare(a.project.updatedAt));
  return c.json({ projects: result });
});

apiApp.post('/api/projects', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const { name, currency, status, expenseLimitMinor, startDate, endDate, categories, cloneFromProjectId } =
    (await c.req.json()) as {
      name: string;
      currency: Currency;
      status?: ProjectStatus;
      expenseLimitMinor?: number | null;
      startDate?: string | null;
      endDate?: string | null;
      categories?: string[];
      cloneFromProjectId?: string | null;
    };
  if (!name?.trim() || name.trim().length > 120) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Tên dự án không hợp lệ (1–120 ký tự)');
  }
  if (
    expenseLimitMinor !== null &&
    expenseLimitMinor !== undefined &&
    !isSafePositiveAmount(expenseLimitMinor)
  ) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Hạn mức phải lớn hơn 0');
  }

  let finalCats = Array.isArray(categories) && categories.length
    ? categories
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 60))
        .slice(0, 30)
    : [...DEFAULT_CATEGORIES];
  if (!finalCats.length) finalCats = [...DEFAULT_CATEGORIES];
  if (cloneFromProjectId && db.projects[cloneFromProjectId]) {
    const canClone = db.members.some(
      (m) => m.projectId === cloneFromProjectId && m.userId === user.id
    );
    if (!canClone) {
      return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền sao chép cấu hình từ dự án này');
    }
    finalCats = [...db.projects[cloneFromProjectId].categories];
  }

  const initialStatus: ProjectStatus =
    status === 'preparing' || status === 'active' ? status : 'active';
  const id = 'p-' + crypto.randomUUID().slice(0, 8);
  const now = new Date().toISOString();
  const project: Project = {
    id,
    name: name.trim(),
    status: initialStatus,
    currency: currency === 'USD' ? 'USD' : 'VND',
    expenseLimitMinor:
      expenseLimitMinor === null || expenseLimitMinor === undefined
        ? null
        : Math.round(expenseLimitMinor),
    startDate: startDate && isSafeDateString(startDate) ? startDate : null,
    endDate: endDate && isSafeDateString(endDate) ? endDate : null,
    ownerId: user.id,
    treasurerId: user.id,
    inviteToken: randomHex(16),
    inviteRevokedAt: null,
    categories: finalCats,
    deleteRequestedAt: null,
    statusBeforeDelete: null,
    fundUnreconciled: false,
    initialFundMinor: 0,
    createdAt: now,
    updatedAt: now,
  };

  db.projects[id] = project;
  db.members.push({
    projectId: id,
    userId: user.id,
    role: 'owner',
    status: 'active',
    joinedAt: now,
  });
  addLog(db, id, user, 'settings', 'Tạo dự án mới', project.name);
  await c.env.persistDb(db);
  return c.json({ project });
});

apiApp.get('/api/projects/:id', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  cleanupExpiredRecords(db);
  const user = c.get('user');
  const detail = buildProjectDetail(db, c.req.param('id'), user.id);
  if (!detail) return jsonError(c, 404, 'NOT_AUTHORIZED', 'Không có quyền xem dự án này');
  return c.json(detail);
});

apiApp.patch('/api/projects/:id/settings', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được chỉnh sửa cài đặt');
  }
  const { name, expenseLimitMinor, categories, startDate, endDate } = (await c.req.json()) as {
    name?: string;
    expenseLimitMinor?: number | null;
    categories?: string[];
    startDate?: string | null;
    endDate?: string | null;
  };
  if (name !== undefined && (!name.trim() || name.trim().length > 120)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Tên dự án không hợp lệ (1–120 ký tự)');
  }
  if (
    expenseLimitMinor !== undefined &&
    expenseLimitMinor !== null &&
    !isSafePositiveAmount(expenseLimitMinor)
  ) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Hạn mức phải lớn hơn 0');
  }

  const oldLimit = project.expenseLimitMinor;
  if (name) project.name = name.trim();
  if (expenseLimitMinor !== undefined) {
    project.expenseLimitMinor =
      expenseLimitMinor === null ? null : Math.round(expenseLimitMinor);
  }
  if (Array.isArray(categories) && categories.length) {
    const cleanCats = categories
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 60))
      .slice(0, 30);
    if (cleanCats.length) project.categories = cleanCats;
  }
  if (startDate !== undefined) {
    project.startDate = startDate && isSafeDateString(startDate) ? startDate : null;
  }
  if (endDate !== undefined) {
    project.endDate = endDate && isSafeDateString(endDate) ? endDate : null;
  }
  project.updatedAt = new Date().toISOString();

  let overLimitCount = 0;
  if (project.expenseLimitMinor !== null) {
    overLimitCount = db.expenses.filter(
      (e) => e.projectId === project.id && e.amountMinor > project.expenseLimitMinor!
    ).length;
  }

  if (oldLimit !== project.expenseLimitMinor) {
    addLog(
      db,
      project.id,
      user,
      'settings',
      'Đổi hạn mức khoản chi',
      `${oldLimit ?? 'Không giới hạn'} → ${project.expenseLimitMinor ?? 'Không giới hạn'}`
    );
  } else {
    addLog(db, project.id, user, 'settings', 'Cập nhật cài đặt dự án', project.name);
  }

  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'project', user.id);
  return c.json({ project, overLimitCount });
});

apiApp.post('/api/projects/:id/status', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được đổi trạng thái');
  }
  const { status } = (await c.req.json()) as { status: ProjectStatus };
  if (!['preparing', 'active', 'ended'].includes(status)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Trạng thái không hợp lệ');
  }
  const now = new Date().toISOString();
  project.status = status;
  project.updatedAt = now;

  if (status === 'ended') {
    for (const exp of db.expenses) {
      if (exp.projectId === project.id && !exp.lockedAt) {
        exp.lockedAt = now;
      }
    }
  }

  const labelMap: Record<ProjectStatus, string> = {
    preparing: 'Chuẩn bị',
    active: 'Đang hoạt động',
    ended: 'Đã kết thúc',
  };
  addLog(db, project.id, user, 'settings', 'Chuyển trạng thái dự án', labelMap[status]);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'project', user.id);
  return c.json({ project });
});

apiApp.post('/api/projects/:id/request-delete', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được xóa dự án');
  }
  project.statusBeforeDelete = project.status;
  project.deleteRequestedAt = new Date().toISOString();
  addLog(db, project.id, user, 'settings', 'Yêu cầu xóa dự án (chờ 7 ngày)', project.name);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'project', user.id);
  return c.json({ project });
});

apiApp.post('/api/projects/:id/restore-delete', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được khôi phục dự án');
  }
  if (project.statusBeforeDelete) project.status = project.statusBeforeDelete;
  project.deleteRequestedAt = null;
  project.statusBeforeDelete = null;
  addLog(db, project.id, user, 'settings', 'Khôi phục dự án từ trạng thái chờ xóa', project.name);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'project', user.id);
  return c.json({ project });
});

// -------- BACKUPS --------
apiApp.post('/api/projects/:id/backups', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được sao lưu');
  }
  const body = (await c.req.json().catch(() => ({}))) as { label?: string };
  const existing = db.backups
    .filter((b) => b.projectId === project.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  if (existing.length >= 5) {
    const oldest = existing[0];
    db.backups = db.backups.filter((b) => b.id !== oldest.id);
  }

  const bk: ProjectBackup = {
    id: 'bk-' + crypto.randomUUID().slice(0, 8),
    projectId: project.id,
    createdBy: user.id,
    createdAt: new Date().toISOString(),
    label: body.label || 'Sao lưu thủ công',
    payload: {
      expenses: JSON.parse(JSON.stringify(db.expenses.filter((e) => e.projectId === project.id))),
      fundTransactions: JSON.parse(
        JSON.stringify(db.fundTransactions.filter((f) => f.projectId === project.id))
      ),
      settlementPayments: JSON.parse(
        JSON.stringify(db.settlementPayments.filter((s) => s.projectId === project.id))
      ),
    },
  };
  db.backups.push(bk);
  addLog(db, project.id, user, 'settings', 'Tạo bản sao lưu tài chính', bk.label);
  await c.env.persistDb(db);
  return c.json({ backup: bk });
});

apiApp.post('/api/projects/:id/backups/:backupId/restore', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được khôi phục');
  }
  const bk = db.backups.find((b) => b.id === c.req.param('backupId') && b.projectId === project.id);
  if (!bk) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy bản sao lưu');

  db.expenses = db.expenses
    .filter((e) => e.projectId !== project.id)
    .concat(JSON.parse(JSON.stringify(bk.payload.expenses)));
  db.fundTransactions = db.fundTransactions
    .filter((f) => f.projectId !== project.id)
    .concat(JSON.parse(JSON.stringify(bk.payload.fundTransactions)));
  db.settlementPayments = db.settlementPayments
    .filter((s) => s.projectId !== project.id)
    .concat(JSON.parse(JSON.stringify(bk.payload.settlementPayments)));

  addLog(db, project.id, user, 'settings', 'Khôi phục dữ liệu tài chính từ sao lưu', bk.label);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'project', user.id);
  return c.json({ ok: true });
});

// -------- INVITE QR & JOIN REQUESTS --------
apiApp.get('/api/join/:token', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const token = c.req.param('token');
  const proj = Object.values(db.projects).find(
    (p) => p.inviteToken === token && !p.inviteRevokedAt && !p.deleteRequestedAt
  );
  if (!proj) {
    return jsonError(c, 404, 'INVALID_TOKEN', 'Mã mời không hợp lệ hoặc đã bị thu hồi');
  }
  const owner = db.users[proj.ownerId];
  const memberCount = db.members.filter((m) => m.projectId === proj.id && m.status === 'active').length;
  const existingMember = db.members.find((m) => m.projectId === proj.id && m.userId === user.id);
  const pendingReq = db.joinRequests.find(
    (jr) => jr.projectId === proj.id && jr.userId === user.id && jr.status === 'pending'
  );
  return c.json({
    project: {
      id: proj.id,
      name: proj.name,
      status: proj.status,
      currency: proj.currency,
      ownerName: owner?.displayName ?? 'Chủ dự án',
      memberCount,
    },
    alreadyMember: existingMember?.status === 'active',
    hasPendingRequest: Boolean(pendingReq),
  });
});

apiApp.post('/api/join/:token', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const token = c.req.param('token');
  const proj = Object.values(db.projects).find(
    (p) => p.inviteToken === token && !p.inviteRevokedAt && !p.deleteRequestedAt
  );
  if (!proj) {
    return jsonError(c, 404, 'INVALID_TOKEN', 'Mã mời không hợp lệ hoặc đã bị thu hồi');
  }
  if (proj.status === 'ended') {
    return jsonError(c, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không nhận thêm thành viên');
  }
  const existingMember = db.members.find(
    (m) => m.projectId === proj.id && m.userId === user.id && m.status === 'active'
  );
  if (existingMember) {
    return jsonError(c, 400, 'DUPLICATE_JOIN_REQUEST', 'Bạn đã là thành viên của dự án này');
  }
  const dupPending = db.joinRequests.find(
    (jr) => jr.projectId === proj.id && jr.userId === user.id && jr.status === 'pending'
  );
  if (dupPending) {
    db.joinRequests.push({
      id: 'jr-' + crypto.randomUUID().slice(0, 8),
      projectId: proj.id,
      userId: user.id,
      status: 'auto_rejected',
      createdAt: new Date().toISOString(),
    });
    addNotification(
      db,
      user.id,
      'join_reviewed',
      'Yêu cầu trùng lặp',
      `Yêu cầu tham gia ${proj.name} của bạn đang chờ duyệt.`,
      proj.id
    );
    await c.env.persistDb(db);
    return jsonError(
      c,
      409,
      'DUPLICATE_JOIN_REQUEST',
      'Bạn đã có yêu cầu tham gia đang chờ duyệt (yêu cầu trùng tự động bị từ chối).'
    );
  }

  const jr: JoinRequest = {
    id: 'jr-' + crypto.randomUUID().slice(0, 8),
    projectId: proj.id,
    userId: user.id,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  db.joinRequests.push(jr);

  for (const m of db.members) {
    if (m.projectId === proj.id && m.status === 'active' && (m.role === 'owner' || m.role === 'admin')) {
      addNotification(
        db,
        m.userId,
        'join_request',
        `Yêu cầu tham gia ${proj.name}`,
        `${user.displayName} muốn tham gia dự án.`,
        proj.id,
        'members'
      );
    }
  }
  await c.env.persistDb(db);
  emitProjectEvent(c, db, proj.id, 'members', user.id);
  return c.json({ joinRequest: jr });
});

apiApp.post('/api/projects/:id/invite/regenerate', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được tạo lại mã QR');
  }
  project.inviteToken = randomHex(16);
  project.inviteRevokedAt = null;
  addLog(db, project.id, user, 'member', 'Tạo mã QR mời mới', project.name);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'members', user.id);
  return c.json({ inviteToken: project.inviteToken });
});

apiApp.post('/api/projects/:id/invite/revoke', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được thu hồi mã QR');
  }
  project.inviteRevokedAt = new Date().toISOString();
  addLog(db, project.id, user, 'member', 'Thu hồi mã QR mời', project.name);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'members', user.id);
  return c.json({ ok: true });
});

apiApp.post('/api/projects/:id/join-requests/:reqId/review', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project) return jsonError(c, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
  const actorMem = db.members.find(
    (m) => m.projectId === project.id && m.userId === user.id && m.status === 'active'
  );
  if (!actorMem || (actorMem.role !== 'owner' && actorMem.role !== 'admin')) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án hoặc Quản trị viên được duyệt');
  }
  const jr = db.joinRequests.find((x) => x.id === c.req.param('reqId') && x.projectId === project.id);
  if (!jr) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy yêu cầu');
  if (jr.status !== 'pending') {
    return jsonError(c, 409, 'ALREADY_PROCESSED', 'Yêu cầu này đã được xử lý trước đó');
  }
  const { decision } = (await c.req.json()) as { decision: 'approve' | 'reject' };
  if (decision !== 'approve' && decision !== 'reject') {
    return jsonError(c, 400, 'INVALID_INPUT', 'Quyết định duyệt không hợp lệ');
  }
  if (decision === 'approve' && project.status === 'ended') {
    return jsonError(c, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không thể thêm thành viên');
  }

  jr.status = decision === 'approve' ? 'approved' : 'rejected';
  jr.reviewedBy = user.id;

  const targetUser = db.users[jr.userId];
  if (decision === 'approve') {
    const prev = db.members.find((m) => m.projectId === project.id && m.userId === jr.userId);
    if (prev) {
      prev.status = 'active';
      prev.leftAt = null;
    } else {
      db.members.push({
        projectId: project.id,
        userId: jr.userId,
        role: 'member',
        status: 'active',
        joinedAt: new Date().toISOString(),
      });
    }
    addLog(db, project.id, user, 'member', 'Duyệt yêu cầu tham gia', targetUser?.displayName ?? jr.userId);
    addNotification(
      db,
      jr.userId,
      'join_reviewed',
      `Đã được duyệt vào ${project.name}`,
      `${user.displayName} đã duyệt yêu cầu tham gia dự án của bạn.`,
      project.id,
      'dash'
    );
  } else {
    addLog(db, project.id, user, 'member', 'Từ chối yêu cầu tham gia', targetUser?.displayName ?? jr.userId);
    addNotification(
      db,
      jr.userId,
      'join_reviewed',
      'Yêu cầu tham gia bị từ chối',
      `Yêu cầu tham gia ${project.name} chưa được chấp thuận.`,
      project.id
    );
  }

  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'members', user.id, [jr.userId]);
  return c.json({ ok: true });
});

// -------- MEMBERS & ROLES --------
apiApp.patch('/api/projects/:id/members/:memberId/role', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được phân quyền');
  }
  const target = db.members.find(
    (m) => m.projectId === project.id && m.userId === c.req.param('memberId') && m.status === 'active'
  );
  if (!target || target.role === 'owner') {
    return jsonError(c, 400, 'INVALID_INPUT', 'Không thể thay đổi vai trò thành viên này');
  }
  const { role } = (await c.req.json()) as { role: 'admin' | 'member' };
  if (role !== 'admin' && role !== 'member') {
    return jsonError(c, 400, 'INVALID_INPUT', 'Vai trò không hợp lệ');
  }
  target.role = role;
  const targetName = db.users[target.userId]?.displayName ?? target.userId;
  addLog(
    db,
    project.id,
    user,
    'role',
    'Đổi vai trò thành viên',
    `${targetName} → ${role === 'admin' ? 'Quản trị viên' : 'Thành viên'}`
  );
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'members', user.id);
  return c.json({ ok: true });
});

apiApp.post('/api/projects/:id/members/:memberId/remove', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project) return jsonError(c, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
  const targetId = c.req.param('memberId');
  const isSelfLeave = targetId === user.id;
  if (!isSelfLeave && project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được xóa thành viên khác');
  }

  if (targetId === project.ownerId) {
    return jsonError(c, 400, 'MEMBER_HAS_OBLIGATIONS', 'Chủ dự án cần chuyển quyền sở hữu trước khi rời');
  }
  const pendingHandover = db.handovers.find((h) => h.projectId === project.id && h.status === 'pending');
  if (
    targetId === project.treasurerId ||
    (pendingHandover && (pendingHandover.fromUserId === targetId || pendingHandover.toUserId === targetId))
  ) {
    return jsonError(
      c,
      400,
      'TREASURER_HANDOVER_REQUIRED',
      'Cần hoàn tất hoặc hủy bàn giao Thủ quỹ trước khi rời/xóa thành viên này'
    );
  }

  const projMembers = db.members.filter((m) => m.projectId === project.id);
  const { balances } = computeProjectFinances({
    project,
    members: projMembers,
    usersById: db.users,
    expenses: db.expenses.filter((e) => e.projectId === project.id),
    fundTransactions: db.fundTransactions.filter((f) => f.projectId === project.id),
    settlementPayments: db.settlementPayments.filter((s) => s.projectId === project.id),
  });
  const bal = balances.find((b) => b.userId === targetId);
  if (bal && bal.netFinalMinor !== 0 && bal.status !== 'settled') {
    return jsonError(
      c,
      400,
      'MEMBER_HAS_OBLIGATIONS',
      `Còn nghĩa vụ tài chính chưa quyết toán (${Math.abs(bal.netFinalMinor)})`,
      { remainingMinor: bal.netFinalMinor }
    );
  }

  const target = projMembers.find((m) => m.userId === targetId);
  if (!target) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy thành viên');
  target.status = isSelfLeave ? 'left' : 'removed';
  target.leftAt = new Date().toISOString();

  const targetName = db.users[targetId]?.displayName ?? targetId;
  addLog(db, project.id, user, 'member', isSelfLeave ? 'Rời dự án' : 'Xóa thành viên', targetName);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'members', user.id, [targetId]);
  return c.json({ ok: true });
});

apiApp.post('/api/projects/:id/transfer-ownership', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được chuyển quyền sở hữu');
  }
  const { newOwnerId } = (await c.req.json()) as { newOwnerId: string };
  const newOwnerMem = db.members.find(
    (m) => m.projectId === project.id && m.userId === newOwnerId && m.status === 'active'
  );
  const oldOwnerMem = db.members.find((m) => m.projectId === project.id && m.userId === user.id);
  if (!newOwnerMem || !oldOwnerMem || newOwnerId === user.id) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Thành viên nhận quyền không hợp lệ');
  }
  oldOwnerMem.role = 'admin';
  newOwnerMem.role = 'owner';
  project.ownerId = newOwnerId;
  const newName = db.users[newOwnerId]?.displayName ?? newOwnerId;
  addLog(db, project.id, user, 'role', 'Chuyển quyền sở hữu dự án', `${user.displayName} → ${newName}`);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'members', user.id);
  return c.json({ ok: true, stillTreasurer: project.treasurerId === user.id });
});

apiApp.get('/api/projects/:id/members/:memberId/qr', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const projectId = c.req.param('id');
  const memberId = c.req.param('memberId');
  const viewer = db.members.find((m) => m.projectId === projectId && m.userId === user.id);
  const target = db.members.find((m) => m.projectId === projectId && m.userId === memberId);
  if (!viewer || !target) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền xem QR thành viên này');
  }
  const targetUser = db.users[memberId];
  return c.json({
    displayName: targetUser?.deletedAt ? 'Thành viên đã xóa tài khoản' : targetUser?.displayName ?? 'Thành viên',
    qrDataUrl: targetUser?.deletedAt ? null : targetUser?.qrDataUrl ?? null,
    qrUpdatedAt: targetUser?.deletedAt ? null : targetUser?.qrUpdatedAt ?? null,
  });
});

// -------- EXPENSES --------
apiApp.post('/api/projects/:id/expenses', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project) return jsonError(c, 404, 'NOT_AUTHORIZED', 'Dự án không tồn tại');
  const mem = db.members.find(
    (m) => m.projectId === project.id && m.userId === user.id && m.status === 'active'
  );
  if (!mem) return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền thêm khoản chi');
  if (project.status === 'ended') {
    return jsonError(c, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không thể thêm khoản chi');
  }

  const {
    spentOn,
    title,
    category,
    amountMinor,
    payerId,
    participantIds,
    companionCounts,
    attachments,
    clientRequestId,
  } = (await c.req.json()) as Omit<
    Expense,
    'id' | 'projectId' | 'createdBy' | 'lockedAt' | 'createdAt' | 'updatedAt'
  >;

  if (clientRequestId) {
    const existing = db.expenses.find(
      (e) => e.projectId === project.id && e.createdBy === user.id && e.clientRequestId === clientRequestId
    );
    if (existing) return c.json({ expense: existing, deduplicated: true });
  }

  if (!title?.trim() || title.trim().length > 200) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Nội dung khoản chi không hợp lệ (1–200 ký tự)');
  }
  if (!isSafePositiveAmount(amountMinor)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Số tiền phải lớn hơn 0');
  }
  if (spentOn && !isSafeDateString(spentOn)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Ngày chi không hợp lệ');
  }
  if (project.expenseLimitMinor !== null && amountMinor > project.expenseLimitMinor) {
    return jsonError(c, 400, 'EXPENSE_OVER_LIMIT', 'Số tiền vượt hạn mức mỗi khoản chi');
  }
  if (!participantIds?.length) {
    return jsonError(c, 400, 'NO_PARTICIPANTS', 'Chọn ít nhất một người chịu khoản chi');
  }
  if (!participantIds.includes(payerId)) {
    return jsonError(
      c,
      400,
      'PAYER_NOT_IN_PARTICIPANTS',
      'Người thanh toán phải nằm trong danh sách chịu chi'
    );
  }
  const activeIds = new Set(
    db.members.filter((m) => m.projectId === project.id && m.status === 'active').map((m) => m.userId)
  );
  if (!activeIds.has(payerId) || participantIds.some((pid) => !activeIds.has(pid))) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Chỉ có thể chọn thành viên đang hoạt động');
  }
  if (attachments !== undefined) {
    if (Array.isArray(attachments) && attachments.length > 3) {
      return jsonError(c, 400, 'ATTACHMENT_LIMIT', 'Tối đa 3 ảnh chứng từ cho mỗi khoản chi');
    }
    if (!validateAttachmentsList(attachments)) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Ảnh chứng từ không hợp lệ (chỉ hỗ trợ PNG/JPEG/WEBP)');
    }
  }
  if (companionCounts !== undefined && companionCounts !== null) {
    if (typeof companionCounts !== 'object' || Array.isArray(companionCounts)) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Số người đi kèm không hợp lệ');
    }
    for (const val of Object.values(companionCounts)) {
      if (
        typeof val !== 'number' ||
        !Number.isInteger(val) ||
        val < 0 ||
        val > MAX_COMPANIONS_PER_MEMBER
      ) {
        return jsonError(c, 400, 'INVALID_INPUT', 'Số người đi kèm phải là số nguyên từ 0 đến 100');
      }
    }
  }

  const dedupedParticipants = Array.from(new Set(participantIds));
  const normalizedCompanions = normalizeCompanionCounts(dedupedParticipants, companionCounts);

  const now = new Date().toISOString();
  const exp: Expense = {
    id: 'exp-' + crypto.randomUUID().slice(0, 8),
    projectId: project.id,
    spentOn: spentOn || now.slice(0, 10),
    title: title.trim(),
    category: (category || project.categories[0] || 'Chi phí khác').slice(0, 60),
    amountMinor: Math.round(amountMinor),
    payerId,
    participantIds: dedupedParticipants,
    ...(Object.keys(normalizedCompanions).length > 0 ? { companionCounts: normalizedCompanions } : {}),
    attachments: attachments ?? [],
    createdBy: user.id,
    lockedAt: null,
    clientRequestId: clientRequestId || crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };

  db.expenses.push(exp);
  project.updatedAt = now;
  addLog(db, project.id, user, 'expense', 'Thêm khoản chi', `${exp.title} (${exp.amountMinor})`);

  for (const pid of exp.participantIds) {
    if (pid !== user.id) {
      addNotification(
        db,
        pid,
        'expense_added',
        `Khoản chi mới: ${exp.title}`,
        `${user.displayName} vừa thêm khoản chi trong ${project.name}.`,
        project.id,
        'expenses'
      );
    }
  }

  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'expenses', user.id);
  return c.json({ expense: exp });
});

apiApp.put('/api/projects/:id/expenses/:expId', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  const exp = db.expenses.find((e) => e.id === c.req.param('expId') && e.projectId === c.req.param('id'));
  if (!project || !exp) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy khoản chi');

  const mem = db.members.find(
    (m) => m.projectId === project.id && m.userId === user.id && m.status === 'active'
  );
  const isTreasurer = project.treasurerId === user.id;
  const canEdit = mem && (isTreasurer || exp.createdBy === user.id);
  if (!canEdit) return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền sửa khoản chi này');

  if (project.status === 'ended') {
    return jsonError(c, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không thể sửa khoản chi');
  }
  if (exp.lockedAt) {
    return jsonError(c, 400, 'EXPENSE_LOCKED', 'Khoản chi đã khóa, cần Chủ dự án mở khóa trước');
  }

  const { spentOn, title, category, amountMinor, payerId, participantIds, companionCounts, attachments } =
    (await c.req.json()) as {
      spentOn?: string;
      title: string;
      category?: string;
      amountMinor: number;
      payerId: string;
      participantIds: string[];
      companionCounts?: Record<string, number>;
      attachments?: Expense['attachments'];
    };
  if (!title?.trim() || title.trim().length > 200) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Nội dung khoản chi không hợp lệ (1–200 ký tự)');
  }
  if (!isSafePositiveAmount(amountMinor)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Số tiền phải lớn hơn 0');
  }
  if (spentOn && !isSafeDateString(spentOn)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Ngày chi không hợp lệ');
  }
  if (
    project.expenseLimitMinor !== null &&
    amountMinor > project.expenseLimitMinor &&
    amountMinor > exp.amountMinor
  ) {
    return jsonError(c, 400, 'EXPENSE_OVER_LIMIT', 'Không thể tăng số tiền vượt hạn mức hiện tại');
  }
  if (!participantIds?.length) {
    return jsonError(c, 400, 'NO_PARTICIPANTS', 'Chọn ít nhất một người chịu khoản chi');
  }
  if (!participantIds.includes(payerId)) {
    return jsonError(
      c,
      400,
      'PAYER_NOT_IN_PARTICIPANTS',
      'Người thanh toán phải nằm trong danh sách chịu chi'
    );
  }
  const activeIds = new Set(
    db.members.filter((m) => m.projectId === project.id && m.status === 'active').map((m) => m.userId)
  );
  const oldSet = new Set(exp.participantIds);
  for (const pid of participantIds) {
    if (!oldSet.has(pid) && !activeIds.has(pid)) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Không thể thêm thành viên đã rời dự án');
    }
  }
  if (attachments !== undefined) {
    if (Array.isArray(attachments) && attachments.length > 3) {
      return jsonError(c, 400, 'ATTACHMENT_LIMIT', 'Tối đa 3 ảnh chứng từ');
    }
    if (!validateAttachmentsList(attachments)) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Ảnh chứng từ không hợp lệ (chỉ hỗ trợ PNG/JPEG/WEBP)');
    }
  }
  if (companionCounts !== undefined && companionCounts !== null) {
    if (typeof companionCounts !== 'object' || Array.isArray(companionCounts)) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Số người đi kèm không hợp lệ');
    }
    for (const val of Object.values(companionCounts)) {
      if (
        typeof val !== 'number' ||
        !Number.isInteger(val) ||
        val < 0 ||
        val > MAX_COMPANIONS_PER_MEMBER
      ) {
        return jsonError(c, 400, 'INVALID_INPUT', 'Số người đi kèm phải là số nguyên từ 0 đến 100');
      }
    }
  }

  const dedupedParticipants = Array.from(new Set(participantIds));
  const normalizedCompanions = normalizeCompanionCounts(dedupedParticipants, companionCounts);

  exp.spentOn = spentOn || exp.spentOn;
  exp.title = title.trim();
  exp.category = (category || exp.category).slice(0, 60);
  exp.amountMinor = Math.round(amountMinor);
  exp.payerId = payerId;
  exp.participantIds = dedupedParticipants;
  if (Object.keys(normalizedCompanions).length > 0) {
    exp.companionCounts = normalizedCompanions;
  } else {
    delete exp.companionCounts;
  }
  if (attachments !== undefined) exp.attachments = attachments;
  exp.updatedAt = new Date().toISOString();
  project.updatedAt = exp.updatedAt;

  addLog(db, project.id, user, 'expense', 'Sửa khoản chi', exp.title);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'expenses', user.id);
  return c.json({ expense: exp });
});

apiApp.delete('/api/projects/:id/expenses/:expId', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  const exp = db.expenses.find((e) => e.id === c.req.param('expId') && e.projectId === c.req.param('id'));
  if (!project || !exp) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy khoản chi');

  const mem = db.members.find(
    (m) => m.projectId === project.id && m.userId === user.id && m.status === 'active'
  );
  const isTreasurer = project.treasurerId === user.id;
  const canDel = mem && (isTreasurer || exp.createdBy === user.id);
  if (!canDel) return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền xóa khoản chi này');

  if (project.status === 'ended') {
    return jsonError(c, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc');
  }
  if (exp.lockedAt) {
    return jsonError(c, 400, 'EXPENSE_LOCKED', 'Khoản chi đã khóa');
  }

  db.expenses = db.expenses.filter((e) => e.id !== exp.id);
  project.updatedAt = new Date().toISOString();
  addLog(db, project.id, user, 'expense', 'Xóa khoản chi', exp.title);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'expenses', user.id);
  return c.json({ ok: true });
});

apiApp.post('/api/projects/:id/expenses/:expId/unlock', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  const exp = db.expenses.find((e) => e.id === c.req.param('expId') && e.projectId === c.req.param('id'));
  if (!project || !exp) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy khoản chi');
  if (project.ownerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được mở khóa khoản chi');
  }
  exp.lockedAt = null;
  addLog(db, project.id, user, 'expense', 'Mở khóa khoản chi', exp.title);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'expenses', user.id);
  return c.json({ expense: exp });
});

// -------- FUND TRANSACTIONS --------
apiApp.post('/api/projects/:id/fund', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project) return jsonError(c, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
  if (project.treasurerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ được ghi nhận giao dịch quỹ');
  }
  if (project.status === 'ended') {
    return jsonError(c, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, quỹ đã bị khóa');
  }
  const pendingHandover = db.handovers.find((h) => h.projectId === project.id && h.status === 'pending');
  if (pendingHandover) {
    return jsonError(
      c,
      409,
      'HANDOVER_IN_PROGRESS',
      'Quỹ đang tạm khóa vì đang trong quá trình bàn giao Thủ quỹ'
    );
  }

  const { kind, memberId, amountMinor, note, attachmentDataUrl, clientRequestId } =
    (await c.req.json()) as {
      kind: FundKind;
      memberId: string;
      amountMinor: number;
      note: string;
      attachmentDataUrl?: string | null;
      clientRequestId?: string;
    };

  if (clientRequestId) {
    const existing = db.fundTransactions.find(
      (f) => f.projectId === project.id && f.clientRequestId === clientRequestId
    );
    if (existing) return c.json({ transaction: existing, deduplicated: true });
  }

  if (!['advance', 'deposit', 'refund'].includes(kind)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Loại giao dịch không hợp lệ');
  }
  if (!db.members.some((m) => m.projectId === project.id && m.userId === memberId)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Thành viên không thuộc dự án này');
  }
  if (!isSafePositiveAmount(amountMinor)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Số tiền phải lớn hơn 0');
  }
  if (!note?.trim() || note.trim().length > 500) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Ghi chú không hợp lệ (1–500 ký tự)');
  }
  if (attachmentDataUrl !== undefined && attachmentDataUrl !== null && attachmentDataUrl !== '') {
    if (!isSafeImageDataUrl(attachmentDataUrl)) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Ảnh chứng từ không hợp lệ (chỉ hỗ trợ PNG/JPEG/WEBP)');
    }
  }

  const now = new Date().toISOString();
  const ft: FundTransaction = {
    id: 'ft-' + crypto.randomUUID().slice(0, 8),
    projectId: project.id,
    kind,
    memberId,
    amountMinor: Math.round(amountMinor),
    note: note.trim(),
    attachmentDataUrl: attachmentDataUrl || null,
    clientRequestId: clientRequestId || crypto.randomUUID(),
    createdBy: user.id,
    createdAt: now,
  };

  db.fundTransactions.push(ft);
  project.updatedAt = now;
  const memberName = db.users[memberId]?.displayName ?? memberId;
  const kindLabel = kind === 'advance' ? 'Tạm ứng' : kind === 'deposit' ? 'Nộp tiền' : 'Hoàn tiền';
  addLog(db, project.id, user, 'fund', `Ghi nhận ${kindLabel}`, `${memberName} · ${ft.note}`);
  addNotification(
    db,
    memberId,
    'payment_confirmed',
    `Thủ quỹ ghi nhận ${kindLabel}`,
    `${user.displayName} đã ghi nhận giao dịch ${kindLabel} trong ${project.name}: ${ft.note}`,
    project.id,
    'fund'
  );

  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'fund', user.id);
  return c.json({ transaction: ft });
});

apiApp.put('/api/projects/:id/initial-fund', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project) return jsonError(c, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
  if (project.treasurerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ được nhập hoặc sửa Quỹ gốc');
  }
  if (project.status === 'ended') {
    return jsonError(c, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, quỹ đã bị khóa');
  }
  const pendingHandover = db.handovers.find((h) => h.projectId === project.id && h.status === 'pending');
  if (pendingHandover) {
    return jsonError(
      c,
      409,
      'HANDOVER_IN_PROGRESS',
      'Quỹ đang tạm khóa vì đang trong quá trình bàn giao Thủ quỹ'
    );
  }

  const { initialFundMinor } = (await c.req.json()) as { initialFundMinor: number };
  if (!isSafeNonNegativeAmount(initialFundMinor)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Quỹ gốc phải là số tiền không âm hợp lệ');
  }

  const normalized = Math.round(initialFundMinor);
  const now = new Date().toISOString();
  project.initialFundMinor = normalized;
  project.updatedAt = now;

  addLog(
    db,
    project.id,
    user,
    'fund',
    'Cập nhật Quỹ gốc',
    `${normalized.toLocaleString('vi-VN')} ${project.currency}`
  );
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'fund', user.id);
  return c.json({ project });
});

// -------- SETTLEMENT --------
apiApp.post('/api/projects/:id/settlement/confirm', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project) return jsonError(c, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
  if (project.treasurerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ được xác nhận thanh toán');
  }

  const { memberId } = (await c.req.json()) as { memberId: string };
  if (memberId === project.treasurerId) {
    return jsonError(
      c,
      400,
      'CANNOT_CONFIRM_TREASURER',
      'Không thể xác nhận thanh toán cho chính Thủ quỹ'
    );
  }

  const projMembers = db.members.filter((m) => m.projectId === project.id);
  const projExpenses = db.expenses.filter((e) => e.projectId === project.id);
  const { balances } = computeProjectFinances({
    project,
    members: projMembers,
    usersById: db.users,
    expenses: projExpenses,
    fundTransactions: db.fundTransactions.filter((f) => f.projectId === project.id),
    settlementPayments: db.settlementPayments.filter((s) => s.projectId === project.id),
  });

  const bal = balances.find((b) => b.userId === memberId);
  if (!bal) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy thành viên');

  const now = new Date().toISOString();
  const existing = db.settlementPayments.find(
    (s) => s.projectId === project.id && s.memberId === memberId
  );
  if (existing) {
    existing.confirmedBy = user.id;
    existing.confirmedAt = now;
    existing.confirmedNetMinor = bal.netFinalMinor;
  } else {
    db.settlementPayments.push({
      projectId: project.id,
      memberId,
      confirmedBy: user.id,
      confirmedAt: now,
      confirmedNetMinor: bal.netFinalMinor,
    });
  }

  for (const e of projExpenses) {
    if (!e.lockedAt) e.lockedAt = now;
  }

  addLog(db, project.id, user, 'settlement', 'Xác nhận thanh toán quyết toán', bal.displayName);
  addNotification(
    db,
    memberId,
    'payment_confirmed',
    `Đã xác nhận thanh toán (${project.name})`,
    `Thủ quỹ ${user.displayName} đã xác nhận trạng thái Đã thanh toán cho bạn.`,
    project.id,
    'settlement'
  );

  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'settlement', user.id);
  return c.json({ ok: true });
});

apiApp.post('/api/projects/:id/settlement/remind', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.treasurerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ được gửi nhắc thanh toán');
  }
  const { memberId } = (await c.req.json()) as { memberId: string };
  const isMember = db.members.some((m) => m.projectId === project.id && m.userId === memberId);
  const target = db.users[memberId];
  if (!isMember || !target) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy thành viên trong dự án');

  addNotification(
    db,
    memberId,
    'payment_reminder',
    `Nhắc quyết toán: ${project.name}`,
    `Thủ quỹ ${user.displayName} nhắc bạn kiểm tra và hoàn tất thanh toán quyết toán.`,
    project.id,
    'settlement'
  );
  addLog(db, project.id, user, 'settlement', 'Gửi nhắc thanh toán', target.displayName);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'notifications', user.id, [memberId]);
  return c.json({ ok: true });
});

// -------- TREASURER HANDOVER --------
apiApp.post('/api/projects/:id/handover/start', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || (project.ownerId !== user.id && project.treasurerId !== user.id)) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền khởi tạo bàn giao');
  }
  const existing = db.handovers.find((h) => h.projectId === project.id && h.status === 'pending');
  if (existing) {
    return jsonError(c, 409, 'HANDOVER_IN_PROGRESS', 'Đang có phiên bàn giao chưa hoàn tất');
  }
  const { toUserId } = (await c.req.json()) as { toUserId: string };
  const target = db.members.find(
    (m) => m.projectId === project.id && m.userId === toUserId && m.status === 'active'
  );
  if (!target || toUserId === project.treasurerId) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Thủ quỹ mới không hợp lệ');
  }

  const { summary } = computeProjectFinances({
    project,
    members: db.members.filter((m) => m.projectId === project.id),
    usersById: db.users,
    expenses: db.expenses.filter((e) => e.projectId === project.id),
    fundTransactions: db.fundTransactions.filter((f) => f.projectId === project.id),
    settlementPayments: db.settlementPayments.filter((s) => s.projectId === project.id),
  });

  const now = new Date();
  const handover: TreasurerHandover = {
    id: 'ho-' + crypto.randomUUID().slice(0, 8),
    projectId: project.id,
    fromUserId: project.treasurerId,
    toUserId,
    reconciledBalanceMinor: summary.fundBalanceMinor,
    reconciledAt: null,
    fromConfirmedAt: null,
    toConfirmedAt: null,
    expiresAt: new Date(now.getTime() + 7 * 86400_000).toISOString(),
    status: 'pending',
    createdAt: now.toISOString(),
  };
  db.handovers.push(handover);
  addNotification(
    db,
    toUserId,
    'handover',
    `Bàn giao Thủ quỹ (${project.name})`,
    `${db.users[project.treasurerId]?.displayName ?? 'Thủ quỹ'} đã bắt đầu bàn giao vai trò Thủ quỹ cho bạn.`,
    project.id,
    'handover'
  );
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'project', user.id);
  return c.json({ handover });
});

apiApp.post('/api/projects/:id/handover/:handoverId/step', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  const h = db.handovers.find(
    (x) => x.id === c.req.param('handoverId') && x.projectId === c.req.param('id') && x.status === 'pending'
  );
  if (!project || !h) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy phiên bàn giao');

  const { action } = (await c.req.json()) as {
    action: 'reconcile' | 'confirm_old' | 'confirm_new' | 'cancel';
  };
  if (!['reconcile', 'confirm_old', 'confirm_new', 'cancel'].includes(action)) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Thao tác bàn giao không hợp lệ');
  }
  const now = new Date().toISOString();

  if (action === 'cancel') {
    if (user.id !== project.ownerId && user.id !== h.fromUserId) {
      return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền hủy bàn giao');
    }
    h.status = 'cancelled';
    addLog(db, project.id, user, 'handover', 'Hủy bàn giao Thủ quỹ', db.users[h.toUserId]?.displayName ?? '');
  } else if (action === 'reconcile') {
    if (user.id !== h.fromUserId && user.id !== h.toUserId && user.id !== project.ownerId) {
      return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền đối chiếu');
    }
    h.reconciledAt = now;
  } else if (action === 'confirm_old') {
    if (user.id !== h.fromUserId && user.id !== project.ownerId) {
      return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ cũ xác nhận bàn giao');
    }
    if (!h.reconciledAt) return jsonError(c, 400, 'INVALID_INPUT', 'Cần đối chiếu số dư trước');
    h.fromConfirmedAt = now;
  } else if (action === 'confirm_new') {
    if (user.id !== h.toUserId) {
      return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ mới được xác nhận tiếp nhận');
    }
    if (!h.fromConfirmedAt) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Thủ quỹ cũ chưa xác nhận bàn giao');
    }
    h.toConfirmedAt = now;
    h.status = 'completed';
    project.treasurerId = h.toUserId;
    project.fundUnreconciled = false;
    const newName = db.users[h.toUserId]?.displayName ?? h.toUserId;
    const oldName = db.users[h.fromUserId]?.displayName ?? h.fromUserId;
    addLog(db, project.id, user, 'handover', 'Hoàn tất bàn giao Thủ quỹ', `${oldName} → ${newName}`);
    addNotification(
      db,
      h.fromUserId,
      'handover',
      `Bàn giao Thủ quỹ hoàn tất (${project.name})`,
      `${newName} đã tiếp nhận vai trò Thủ quỹ.`,
      project.id,
      'handover'
    );
  }

  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'project', user.id);
  return c.json({ handover: h, project });
});

apiApp.post('/api/projects/:id/fund/reconcile-confirm', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || project.treasurerId !== user.id) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ hiện tại xác nhận tiếp nhận quỹ');
  }
  project.fundUnreconciled = false;
  addLog(db, project.id, user, 'handover', 'Xác nhận đối chiếu số dư quỹ sau can thiệp quản trị', project.name);
  await c.env.persistDb(db);
  emitProjectEvent(c, db, project.id, 'fund', user.id);
  return c.json({ project });
});

// -------- REPORT LINKS --------
apiApp.post('/api/projects/:id/report-links', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || (project.ownerId !== user.id && project.treasurerId !== user.id)) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án hoặc Thủ quỹ được tạo link báo cáo');
  }
  const link: ReportLink = {
    id: 'rl-' + crypto.randomUUID().slice(0, 8),
    projectId: project.id,
    token: randomHex(16),
    createdBy: user.id,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  };
  db.reportLinks.push(link);
  await c.env.persistDb(db);
  return c.json({ reportLink: link });
});

apiApp.post('/api/projects/:id/report-links/:linkId/revoke', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const project = db.projects[c.req.param('id')];
  if (!project || (project.ownerId !== user.id && project.treasurerId !== user.id)) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Không có quyền thu hồi link');
  }
  const rl = db.reportLinks.find((x) => x.id === c.req.param('linkId') && x.projectId === project.id);
  if (rl) rl.revokedAt = new Date().toISOString();
  await c.env.persistDb(db);
  return c.json({ ok: true });
});

apiApp.get('/api/reports/token/:token', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const token = c.req.param('token');
  const rl = db.reportLinks.find((x) => x.token === token && !x.revokedAt);
  if (!rl) return jsonError(c, 404, 'INVALID_TOKEN', 'Link báo cáo không hợp lệ hoặc đã thu hồi');
  const detail = buildProjectDetail(db, rl.projectId, user.id);
  if (!detail) {
    return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ thành viên của dự án mới xem được báo cáo này');
  }
  return c.json(detail);
});

// -------- NOTIFICATIONS & FEEDBACK & ADMIN --------
apiApp.get('/api/notifications', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  cleanupExpiredRecords(db);
  const user = c.get('user');
  const list = db.notifications
    .filter((n) => n.userId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return c.json({ notifications: list });
});

apiApp.post('/api/feedback', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  const { type, body, attachments } = (await c.req.json()) as {
    type: FeedbackType;
    body: string;
    attachments?: string[];
  };
  if (!body?.trim() || body.trim().length > 4000) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Mô tả góp ý hoặc lỗi không hợp lệ (1–4000 ký tự)');
  }
  if (attachments !== undefined) {
    if (!Array.isArray(attachments) || attachments.length > 3) {
      return jsonError(c, 400, 'ATTACHMENT_LIMIT', 'Tối đa 3 ảnh đính kèm');
    }
    if (attachments.some((src) => !isSafeImageDataUrl(src))) {
      return jsonError(c, 400, 'INVALID_INPUT', 'Ảnh đính kèm không hợp lệ (chỉ hỗ trợ PNG/JPEG/WEBP)');
    }
  }
  const code = 'FB-' + (1050 + db.feedbacks.length);
  const fb: FeedbackItem = {
    id: 'fb-' + crypto.randomUUID().slice(0, 8),
    code,
    userId: user.id,
    userEmail: user.email,
    type: ['suggestion', 'bug', 'other'].includes(type) ? type : 'suggestion',
    body: body.trim(),
    attachments: attachments ?? [],
    createdAt: new Date().toISOString(),
  };
  db.feedbacks.push(fb);
  await c.env.persistDb(db);
  return c.json({ feedback: fb });
});

apiApp.get('/api/admin/overview', requireAuthMiddleware, (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (!user.isAdmin) return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Admin hệ thống được truy cập');
  const feedbacks = [...db.feedbacks].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const projects = Object.values(db.projects).map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    ownerName: db.users[p.ownerId]?.displayName ?? p.ownerId,
    treasurerName: db.users[p.treasurerId]?.displayName ?? p.treasurerId,
    ownerId: p.ownerId,
    treasurerId: p.treasurerId,
    activeMembers: db.members
      .filter((m) => m.projectId === p.id && m.status === 'active')
      .map((m) => ({
        userId: m.userId,
        displayName: db.users[m.userId]?.displayName ?? m.userId,
        role: m.role,
      })),
  }));
  return c.json({ feedbacks, projects });
});

apiApp.post('/api/admin/reassign-roles', requireAuthMiddleware, async (c) => {
  const db = c.get('db');
  const user = c.get('user');
  if (!user.isAdmin) return jsonError(c, 403, 'NOT_AUTHORIZED', 'Chỉ Admin hệ thống được thực hiện');
  const { projectId, newOwnerId, newTreasurerId, reason } = (await c.req.json()) as {
    projectId: string;
    newOwnerId?: string;
    newTreasurerId?: string;
    reason: string;
  };
  const project = db.projects[projectId];
  if (!project) return jsonError(c, 404, 'INVALID_INPUT', 'Không tìm thấy dự án');
  if (!reason?.trim() || reason.trim().length > 500) {
    return jsonError(c, 400, 'INVALID_INPUT', 'Nhập lý do can thiệp quản trị (1–500 ký tự)');
  }

  const activeMembers = db.members.filter((m) => m.projectId === projectId && m.status === 'active');
  if (newOwnerId) {
    const m = activeMembers.find((x) => x.userId === newOwnerId);
    if (!m) return jsonError(c, 400, 'INVALID_INPUT', 'Chủ dự án mới phải là thành viên đang hoạt động');
    const old = activeMembers.find((x) => x.userId === project.ownerId);
    if (old && old.userId !== newOwnerId) old.role = 'admin';
    m.role = 'owner';
    project.ownerId = newOwnerId;
  }
  if (newTreasurerId) {
    const m = activeMembers.find((x) => x.userId === newTreasurerId);
    if (!m) return jsonError(c, 400, 'INVALID_INPUT', 'Thủ quỹ mới phải là thành viên đang hoạt động');
    project.treasurerId = newTreasurerId;
    project.fundUnreconciled = true;
  }

  addLog(db, projectId, user, 'admin', 'Can thiệp phân quyền quản trị', reason.trim());
  for (const m of activeMembers) {
    addNotification(
      db,
      m.userId,
      'admin_intervention',
      `Can thiệp quản trị trong ${project.name}`,
      `Admin hệ thống đã cập nhật vai trò điều hành. Lý do: ${reason.trim()}`,
      project.id,
      'dash'
    );
  }
  await c.env.persistDb(db);
  emitProjectEvent(c, db, projectId, 'project', user.id);
  return c.json({ ok: true });
});
