import express, { Request as ExpressRequest, Response as ExpressResponse } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import {
  apiApp,
  DEFAULT_CATEGORIES,
  resolveAuthUserFromToken,
  type ApiHostBindings,
  type BroadcastPayload,
  type DatabaseSchema,
} from './src/server/apiApp';
import {
  enqueueSupabaseSync,
  isSupabaseEnabled,
  loadStateFromSupabase,
  markSupabaseLoadedSnapshot,
} from './src/server/supabaseStore';
import type {
  ActivityLog,
  Expense,
  FeedbackItem,
  FundTransaction,
  JoinRequest,
  NotificationItem,
  Project,
  ProjectBackup,
  ProjectMember,
  SettlementPayment,
  UserProfile,
} from './src/shared/types';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'splitfun-db.json');

function hashPasswordSync(pw: string): string {
  return crypto.createHash('sha256').update(pw + '_splitfun_salt').digest('hex');
}

function makeSampleQrDataUrl(label: string): string {
  let hash = 7;
  for (let i = 0; i < label.length; i++) hash = (hash * 31 + label.charCodeAt(i)) | 0;
  const rnd = () => {
    hash = (hash * 1103515245 + 12345) & 0x7fffffff;
    return hash / 0x7fffffff;
  };
  const N = 21;
  let rects = '';
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const corner = [
        [0, 0],
        [0, 14],
        [14, 0],
      ].find(([a, b]) => i >= a && i < a + 7 && j >= b && j < b + 7);
      let on = false;
      if (corner) {
        const a = i - corner[0];
        const b = j - corner[1];
        on = a % 6 === 0 || b % 6 === 0 || (a > 1 && a < 5 && b > 1 && b < 5);
      } else {
        on = rnd() > 0.48;
      }
      if (on) rects += `<rect x="${j}" y="${i}" width="1" height="1"/>`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 25 25" width="320" height="320"><rect x="-2" y="-2" width="25" height="25" fill="#ffffff"/><g fill="#0F1B33">${rects}</g></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

function createInitialDb(): DatabaseSchema {
  const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();

  const users: Record<string, UserProfile> = {
    'u-son': {
      id: 'u-son',
      displayName: 'Sơn',
      email: 'son@splitfun.vn',
      provider: 'email',
      passwordHash: hashPasswordSync('SplitFun123'),
      qrDataUrl: makeSampleQrDataUrl('VietQR-Son-970436'),
      qrUpdatedAt: daysAgo(12),
      locale: 'vi',
      theme: 'system',
      isAdmin: true,
      failedAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      createdAt: daysAgo(45),
    },
    'u-sanh': {
      id: 'u-sanh',
      displayName: 'Sanh',
      email: 'sanh@splitfun.vn',
      provider: 'google',
      qrDataUrl: makeSampleQrDataUrl('VietQR-Sanh-970415'),
      qrUpdatedAt: daysAgo(3),
      locale: 'vi',
      theme: 'system',
      isAdmin: false,
      failedAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      createdAt: daysAgo(40),
    },
    'u-lu': {
      id: 'u-lu',
      displayName: 'Lư',
      email: 'lu@splitfun.vn',
      provider: 'facebook',
      qrDataUrl: null,
      qrUpdatedAt: null,
      locale: 'vi',
      theme: 'system',
      isAdmin: false,
      failedAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      createdAt: daysAgo(38),
    },
    'u-phuong': {
      id: 'u-phuong',
      displayName: 'Phượng',
      email: 'phuong@splitfun.vn',
      provider: 'google',
      qrDataUrl: makeSampleQrDataUrl('VietQR-Phuong-970422'),
      qrUpdatedAt: daysAgo(20),
      locale: 'vi',
      theme: 'system',
      isAdmin: false,
      failedAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      createdAt: daysAgo(35),
    },
    'u-minhanh': {
      id: 'u-minhanh',
      displayName: 'Minh Anh',
      email: 'minhanh@splitfun.vn',
      provider: 'email',
      passwordHash: hashPasswordSync('SplitFun123'),
      qrDataUrl: null,
      qrUpdatedAt: null,
      locale: 'vi',
      theme: 'system',
      isAdmin: false,
      failedAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      createdAt: daysAgo(15),
    },
    'u-hoang': {
      id: 'u-hoang',
      displayName: 'Hoàng',
      email: 'hoang@splitfun.vn',
      provider: 'google',
      qrDataUrl: null,
      qrUpdatedAt: null,
      locale: 'vi',
      theme: 'system',
      isAdmin: false,
      failedAttempts: 0,
      lockedUntil: null,
      deletedAt: null,
      createdAt: daysAgo(10),
    },
  };

  const projects: Record<string, Project> = {
    'p-dalat': {
      id: 'p-dalat',
      name: 'Đà Lạt 11/2026',
      status: 'active',
      currency: 'VND',
      expenseLimitMinor: 10_000_000,
      startDate: '2026-11-20',
      endDate: '2026-11-24',
      ownerId: 'u-son',
      treasurerId: 'u-son',
      inviteToken: 'dalat-nov-2026-qr8f3k',
      inviteRevokedAt: null,
      categories: [...DEFAULT_CATEGORIES],
      deleteRequestedAt: null,
      statusBeforeDelete: null,
      fundUnreconciled: false,
      createdAt: daysAgo(20),
      updatedAt: daysAgo(1),
    },
    'p-phuquoc': {
      id: 'p-phuquoc',
      name: 'Phú Quốc hè 2027',
      status: 'preparing',
      currency: 'VND',
      expenseLimitMinor: 15_000_000,
      startDate: '2027-06-15',
      endDate: '2027-06-19',
      ownerId: 'u-son',
      treasurerId: 'u-son',
      inviteToken: 'phuquoc-2027-invite',
      inviteRevokedAt: null,
      categories: [...DEFAULT_CATEGORIES],
      deleteRequestedAt: null,
      statusBeforeDelete: null,
      fundUnreconciled: false,
      createdAt: daysAgo(12),
      updatedAt: daysAgo(5),
    },
    'p-tokyo': {
      id: 'p-tokyo',
      name: 'Tokyo Team Trip (USD)',
      status: 'active',
      currency: 'USD',
      expenseLimitMinor: 200_000,
      startDate: '2026-10-10',
      endDate: '2026-10-16',
      ownerId: 'u-sanh',
      treasurerId: 'u-sanh',
      inviteToken: 'tokyo-usd-2026',
      inviteRevokedAt: null,
      categories: [...DEFAULT_CATEGORIES],
      deleteRequestedAt: null,
      statusBeforeDelete: null,
      fundUnreconciled: false,
      createdAt: daysAgo(30),
      updatedAt: daysAgo(3),
    },
    'p-teambuilding': {
      id: 'p-teambuilding',
      name: 'Team building Q3',
      status: 'ended',
      currency: 'VND',
      expenseLimitMinor: null,
      startDate: '2026-09-12',
      endDate: '2026-09-14',
      ownerId: 'u-son',
      treasurerId: 'u-son',
      inviteToken: 'tb-q3-ended',
      inviteRevokedAt: null,
      categories: [...DEFAULT_CATEGORIES],
      deleteRequestedAt: null,
      statusBeforeDelete: null,
      fundUnreconciled: false,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(25),
    },
  };

  const members: ProjectMember[] = [
    { projectId: 'p-dalat', userId: 'u-son', role: 'owner', status: 'active', joinedAt: daysAgo(20) },
    { projectId: 'p-dalat', userId: 'u-sanh', role: 'admin', status: 'active', joinedAt: daysAgo(19) },
    { projectId: 'p-dalat', userId: 'u-lu', role: 'member', status: 'active', joinedAt: daysAgo(19) },
    { projectId: 'p-dalat', userId: 'u-phuong', role: 'member', status: 'active', joinedAt: daysAgo(19) },

    { projectId: 'p-phuquoc', userId: 'u-son', role: 'owner', status: 'active', joinedAt: daysAgo(12) },
    { projectId: 'p-phuquoc', userId: 'u-phuong', role: 'member', status: 'active', joinedAt: daysAgo(11) },

    { projectId: 'p-tokyo', userId: 'u-sanh', role: 'owner', status: 'active', joinedAt: daysAgo(30) },
    { projectId: 'p-tokyo', userId: 'u-son', role: 'member', status: 'active', joinedAt: daysAgo(29) },
    { projectId: 'p-tokyo', userId: 'u-phuong', role: 'member', status: 'active', joinedAt: daysAgo(29) },

    { projectId: 'p-teambuilding', userId: 'u-son', role: 'owner', status: 'active', joinedAt: daysAgo(60) },
    { projectId: 'p-teambuilding', userId: 'u-sanh', role: 'member', status: 'active', joinedAt: daysAgo(59) },
    { projectId: 'p-teambuilding', userId: 'u-lu', role: 'member', status: 'active', joinedAt: daysAgo(59) },
    { projectId: 'p-teambuilding', userId: 'u-phuong', role: 'member', status: 'active', joinedAt: daysAgo(59) },
  ];

  const joinRequests: JoinRequest[] = [
    {
      id: 'jr-1',
      projectId: 'p-dalat',
      userId: 'u-minhanh',
      status: 'pending',
      createdAt: daysAgo(1),
    },
    {
      id: 'jr-2',
      projectId: 'p-dalat',
      userId: 'u-hoang',
      status: 'pending',
      createdAt: daysAgo(0),
    },
  ];

  const expenses: Expense[] = [
    {
      id: 'exp-1',
      projectId: 'p-dalat',
      spentOn: '2026-11-20',
      title: 'Vé máy bay Hà Nội – Đà Lạt',
      category: 'Di chuyển',
      amountMinor: 6_400_000,
      payerId: 'u-son',
      participantIds: ['u-son', 'u-sanh', 'u-lu', 'u-phuong'],
      attachments: [],
      createdBy: 'u-son',
      lockedAt: null,
      clientRequestId: 'seed-exp-1',
      createdAt: daysAgo(9),
      updatedAt: daysAgo(9),
    },
    {
      id: 'exp-2',
      projectId: 'p-dalat',
      spentOn: '2026-11-20',
      title: 'Khách sạn 3 đêm',
      category: 'Lưu trú',
      amountMinor: 4_500_000,
      payerId: 'u-sanh',
      participantIds: ['u-son', 'u-sanh', 'u-lu', 'u-phuong'],
      attachments: [],
      createdBy: 'u-sanh',
      lockedAt: null,
      clientRequestId: 'seed-exp-2',
      createdAt: daysAgo(9),
      updatedAt: daysAgo(9),
    },
    {
      id: 'exp-3',
      projectId: 'p-dalat',
      spentOn: '2026-11-21',
      title: 'Taxi sân bay',
      category: 'Di chuyển',
      amountMinor: 360_000,
      payerId: 'u-lu',
      participantIds: ['u-son', 'u-lu', 'u-phuong'],
      attachments: [],
      createdBy: 'u-lu',
      lockedAt: null,
      clientRequestId: 'seed-exp-3',
      createdAt: daysAgo(8),
      updatedAt: daysAgo(8),
    },
    {
      id: 'exp-4',
      projectId: 'p-dalat',
      spentOn: '2026-11-21',
      title: 'Lẩu gà lá é',
      category: 'Ăn uống',
      amountMinor: 1_260_000,
      payerId: 'u-phuong',
      participantIds: ['u-son', 'u-sanh', 'u-lu', 'u-phuong'],
      attachments: [],
      createdBy: 'u-phuong',
      lockedAt: null,
      clientRequestId: 'seed-exp-4',
      createdAt: daysAgo(8),
      updatedAt: daysAgo(8),
    },
    {
      id: 'exp-5',
      projectId: 'p-dalat',
      spentOn: '2026-11-22',
      title: 'Vé vườn hoa thành phố',
      category: 'Vui chơi/tham quan',
      amountMinor: 280_000,
      payerId: 'u-sanh',
      participantIds: ['u-sanh', 'u-phuong'],
      attachments: [],
      createdBy: 'u-sanh',
      lockedAt: null,
      clientRequestId: 'seed-exp-5',
      createdAt: daysAgo(7),
      updatedAt: daysAgo(7),
    },
    {
      id: 'exp-t1',
      projectId: 'p-tokyo',
      spentOn: '2026-10-11',
      title: 'Shinkansen Tickets (3 pax)',
      category: 'Di chuyển',
      amountMinor: 42_000,
      payerId: 'u-sanh',
      participantIds: ['u-sanh', 'u-son', 'u-phuong'],
      attachments: [],
      createdBy: 'u-sanh',
      lockedAt: null,
      clientRequestId: 'seed-exp-t1',
      createdAt: daysAgo(15),
      updatedAt: daysAgo(15),
    },
    {
      id: 'exp-t2',
      projectId: 'p-tokyo',
      spentOn: '2026-10-12',
      title: 'Tsukiji Seafood Dinner',
      category: 'Ăn uống',
      amountMinor: 18_550,
      payerId: 'u-phuong',
      participantIds: ['u-sanh', 'u-son', 'u-phuong'],
      attachments: [],
      createdBy: 'u-phuong',
      lockedAt: null,
      clientRequestId: 'seed-exp-t2',
      createdAt: daysAgo(14),
      updatedAt: daysAgo(14),
    },
    {
      id: 'exp-tb1',
      projectId: 'p-teambuilding',
      spentOn: '2026-09-12',
      title: 'Thuê xe 16 chỗ & Resort',
      category: 'Lưu trú',
      amountMinor: 8_000_000,
      payerId: 'u-son',
      participantIds: ['u-son', 'u-sanh', 'u-lu', 'u-phuong'],
      attachments: [],
      createdBy: 'u-son',
      lockedAt: daysAgo(25),
      clientRequestId: 'seed-exp-tb1',
      createdAt: daysAgo(50),
      updatedAt: daysAgo(25),
    },
  ];

  const fundTransactions: FundTransaction[] = [
    {
      id: 'ft-1',
      projectId: 'p-dalat',
      kind: 'advance',
      memberId: 'u-sanh',
      amountMinor: 2_000_000,
      note: 'Tạm ứng quỹ chuyến đi Đà Lạt',
      attachmentDataUrl: null,
      clientRequestId: 'seed-ft-1',
      createdBy: 'u-son',
      createdAt: daysAgo(11),
    },
    {
      id: 'ft-2',
      projectId: 'p-dalat',
      kind: 'deposit',
      memberId: 'u-lu',
      amountMinor: 1_000_000,
      note: 'Nộp quỹ đợt 1',
      attachmentDataUrl: null,
      clientRequestId: 'seed-ft-2',
      createdBy: 'u-son',
      createdAt: daysAgo(10),
    },
    {
      id: 'ft-3',
      projectId: 'p-dalat',
      kind: 'advance',
      memberId: 'u-phuong',
      amountMinor: 1_000_000,
      note: 'Ứng thêm tiền ăn uống',
      attachmentDataUrl: null,
      clientRequestId: 'seed-ft-3',
      createdBy: 'u-son',
      createdAt: daysAgo(9),
    },
  ];

  const settlementPayments: SettlementPayment[] = [
    {
      projectId: 'p-teambuilding',
      memberId: 'u-sanh',
      confirmedBy: 'u-son',
      confirmedAt: daysAgo(26),
      confirmedNetMinor: -2_000_000,
    },
    {
      projectId: 'p-teambuilding',
      memberId: 'u-lu',
      confirmedBy: 'u-son',
      confirmedAt: daysAgo(26),
      confirmedNetMinor: -2_000_000,
    },
    {
      projectId: 'p-teambuilding',
      memberId: 'u-phuong',
      confirmedBy: 'u-son',
      confirmedAt: daysAgo(26),
      confirmedNetMinor: -2_000_000,
    },
  ];

  const backups: ProjectBackup[] = [
    {
      id: 'bk-1',
      projectId: 'p-dalat',
      createdBy: 'u-son',
      createdAt: daysAgo(2),
      label: 'Trước khi chốt vé vườn hoa',
      payload: {
        expenses: expenses.filter((e) => e.projectId === 'p-dalat').slice(0, 4),
        fundTransactions: fundTransactions.filter((f) => f.projectId === 'p-dalat'),
        settlementPayments: [],
      },
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'n-1',
      userId: 'u-son',
      projectId: 'p-dalat',
      kind: 'join_request',
      title: 'Yêu cầu tham gia mới',
      body: 'Minh Anh và Hoàng đã gửi yêu cầu tham gia dự án Đà Lạt 11/2026.',
      targetScreen: 'members',
      createdAt: daysAgo(0),
    },
    {
      id: 'n-2',
      userId: 'u-son',
      projectId: 'p-dalat',
      kind: 'expense_added',
      title: 'Khoản chi mới: Vé vườn hoa thành phố',
      body: 'Sanh vừa thêm khoản chi 280.000 ₫ trong Đà Lạt 11/2026.',
      targetScreen: 'expenses',
      createdAt: daysAgo(7),
    },
    {
      id: 'n-3',
      userId: 'u-phuong',
      projectId: 'p-dalat',
      kind: 'qr_updated',
      title: 'Sanh vừa cập nhật QR nhận tiền',
      body: 'QR của Sanh mới được cập nhật 3 ngày trước. Hãy kiểm tra lại thông tin trước khi chuyển khoản.',
      targetScreen: 'settlement',
      createdAt: daysAgo(3),
    },
    {
      id: 'n-4',
      userId: 'u-phuong',
      projectId: 'p-dalat',
      kind: 'payment_reminder',
      title: 'Nhắc quyết toán Đà Lạt 11/2026',
      body: 'Còn khoản cần chuyển 1.040.000 ₫ cho Thủ quỹ Sơn.',
      targetScreen: 'settlement',
      createdAt: daysAgo(1),
    },
  ];

  const activityLogs: ActivityLog[] = [
    {
      id: 'log-1',
      projectId: 'p-dalat',
      actorId: 'u-sanh',
      actorName: 'Sanh',
      kind: 'expense',
      action: 'Thêm khoản chi',
      objectLabel: 'Vé vườn hoa thành phố (280.000 ₫)',
      createdAt: daysAgo(7),
    },
    {
      id: 'log-2',
      projectId: 'p-dalat',
      actorId: 'u-son',
      actorName: 'Sơn',
      kind: 'fund',
      action: 'Ghi nhận tạm ứng',
      objectLabel: 'Phượng · 1.000.000 ₫',
      createdAt: daysAgo(9),
    },
    {
      id: 'log-3',
      projectId: 'p-dalat',
      actorId: 'u-son',
      actorName: 'Sơn',
      kind: 'role',
      action: 'Phân quyền thành viên',
      objectLabel: 'Sanh → Quản trị viên',
      createdAt: daysAgo(18),
    },
    {
      id: 'log-4',
      projectId: 'p-dalat',
      actorId: 'u-son',
      actorName: 'Sơn',
      kind: 'member',
      action: 'Duyệt thành viên',
      objectLabel: 'Lư, Phượng tham gia dự án',
      createdAt: daysAgo(19),
    },
  ];

  const feedbacks: FeedbackItem[] = [
    {
      id: 'fb-1',
      code: 'FB-1042',
      userId: 'u-phuong',
      userEmail: 'phuong@splitfun.vn',
      type: 'bug',
      body: 'Ảnh chứng từ HEIC từ iPhone đôi khi xoay ngang trước khi chuyển đổi.',
      attachments: [],
      createdAt: daysAgo(2),
    },
    {
      id: 'fb-2',
      code: 'FB-1041',
      userId: 'u-sanh',
      userEmail: 'sanh@splitfun.vn',
      type: 'suggestion',
      body: 'Mong muốn có thêm cảnh báo khi đổi mã QR sát ngày quyết toán.',
      attachments: [],
      createdAt: daysAgo(4),
    },
  ];

  return {
    users,
    sessions: {},
    otps: {},
    projects,
    members,
    joinRequests,
    expenses,
    fundTransactions,
    settlementPayments,
    handovers: [],
    backups,
    reportLinks: [],
    notifications,
    activityLogs,
    feedbacks,
  };
}

function loadLocalDb(): DatabaseSchema {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    return JSON.parse(raw) as DatabaseSchema;
  } catch {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
}

let db: DatabaseSchema = loadLocalDb();
let supabaseInitPromise: Promise<void> | null = null;
let supabaseLoaded = false;

async function ensureDbReady(): Promise<void> {
  if (!isSupabaseEnabled()) return;
  if (supabaseLoaded) return;
  if (!supabaseInitPromise) {
    supabaseInitPromise = (async () => {
      const state = await loadStateFromSupabase();
      db = {
        ...state,
        sessions: {},
        otps: {},
      };
      markSupabaseLoadedSnapshot(state);
      supabaseLoaded = true;
    })().catch((err) => {
      supabaseInitPromise = null;
      throw err;
    });
  }
  await supabaseInitPromise;
}

async function saveDb(nextDb: DatabaseSchema): Promise<void> {
  db = nextDb;
  if (isSupabaseEnabled()) {
    await enqueueSupabaseSync({
      users: db.users,
      projects: db.projects,
      members: db.members,
      joinRequests: db.joinRequests,
      expenses: db.expenses,
      fundTransactions: db.fundTransactions,
      settlementPayments: db.settlementPayments,
      handovers: db.handovers,
      backups: db.backups,
      reportLinks: db.reportLinks,
      notifications: db.notifications,
      activityLogs: db.activityLogs,
      feedbacks: db.feedbacks,
    });
    return;
  }
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
}

type SseClient = { res: ExpressResponse; userId: string };
const sseClients = new Set<SseClient>();

function broadcastEvent(payload: BroadcastPayload) {
  const data = JSON.stringify({ ...payload, timestamp: Date.now() });
  for (const client of sseClients) {
    try {
      client.res.write(`data: ${data}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

const nodeBindings: ApiHostBindings = {
  env: {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    APP_URL: process.env.APP_URL,
  },
  getDb: async () => {
    nodeBindings.env.SUPABASE_URL = process.env.SUPABASE_URL;
    nodeBindings.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
    nodeBindings.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
    nodeBindings.env.APP_URL = process.env.APP_URL;
    await ensureDbReady();
    return db;
  },
  persistDb: saveDb,
  broadcastEvent,
};

async function startServer() {
  const app = express();

  app.get('/api/events', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const token = String(req.query.token || '');
      const resolved = await resolveAuthUserFromToken(token, nodeBindings);
      if (!resolved) return res.status(401).end();

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ scope: 'connected' })}\n\n`);
      const client: SseClient = { res, userId: resolved.user.id };
      sseClients.add(client);
      req.on('close', () => sseClients.delete(client));
    } catch {
      res.status(401).end();
    }
  });

  app.use(
    '/api',
    express.raw({ type: '*/*', limit: '15mb' }),
    async (req: ExpressRequest, res: ExpressResponse) => {
      try {
        const origin = `${req.protocol}://${req.get('host')}`;
        const fullUrl = new URL(req.originalUrl, origin).toString();
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (typeof v === 'string') headers.set(k, v);
          else if (Array.isArray(v)) headers.set(k, v.join(', '));
        }
        const hasBody =
          req.method !== 'GET' &&
          req.method !== 'HEAD' &&
          Buffer.isBuffer(req.body) &&
          req.body.length > 0;
        const webReq = new Request(fullUrl, {
          method: req.method,
          headers,
          body: hasBody ? new Uint8Array(req.body) : undefined,
        });

        const webRes = await apiApp.fetch(webReq, nodeBindings);
        res.status(webRes.status);
        webRes.headers.forEach((v, k) => {
          res.setHeader(k, v);
        });
        const buf = Buffer.from(await webRes.arrayBuffer());
        res.send(buf);
      } catch (err) {
        console.error('API bridge error:', err);
        res.status(500).json({ error: 'INVALID_INPUT', message: 'Lỗi máy chủ nội bộ' });
      }
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SplitFun server running on http://localhost:${PORT}`);
  });
}

startServer();
