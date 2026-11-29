import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { computeProjectFinances } from './src/shared/finance';
import {
  enqueueSupabaseSync,
  exchangeSupabaseOAuth,
  getSupabaseEnabledProviders,
  getSupabaseOAuthUrl,
  isSupabaseEnabled,
  loadStateFromSupabase,
  markSupabaseLoadedSnapshot,
  requestSupabaseOtp,
  signInWithSupabaseEmail,
  signOutSupabaseUser,
  signUpWithSupabaseEmail,
  verifySupabaseBearerToken,
  verifySupabaseOtp,
} from './src/server/supabaseStore';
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
  MemberRole,
  NotificationItem,
  Project,
  ProjectBackup,
  ProjectCardDTO,
  ProjectDetailDTO,
  ProjectMember,
  ProjectStatus,
  ReportLink,
  SettlementPayment,
  TreasurerHandover,
  UserProfile,
} from './src/shared/types';

const DEFAULT_CATEGORIES = [
  'Di chuyển',
  'Ăn uống',
  'Lưu trú',
  'Vui chơi/tham quan',
  'Mua sắm',
  'Chi phí khác',
];

interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
  lastActiveAt: string;
}

interface OtpChallenge {
  email: string;
  code: string;
  purpose: 'register' | 'forgot' | 'unlock';
  pendingUser?: {
    displayName: string;
    passwordHash: string;
  };
  expiresAt: string;
}

interface DatabaseSchema {
  users: Record<string, UserProfile>;
  sessions: Record<string, SessionRecord>;
  otps: Record<string, OtpChallenge>;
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

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'splitfun-db.json');

function hashPassword(pw: string): string {
  return crypto.createHash('sha256').update(pw + '_splitfun_salt').digest('hex');
}

function makeSampleQrDataUrl(label: string): string {
  // Deterministic crisp SVG data URI representing a personal bank QR card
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
  const now = new Date('2026-11-29T02:00:00.000Z').toISOString();
  const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString();

  const users: Record<string, UserProfile> = {
    'u-son': {
      id: 'u-son',
      displayName: 'Sơn',
      email: 'son@splitfun.vn',
      provider: 'email',
      passwordHash: hashPassword('SplitFun123'),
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
      qrUpdatedAt: daysAgo(3), // Changed within 7 days to demonstrate R-3.2 warning!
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
      passwordHash: hashPassword('SplitFun123'),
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
      expenseLimitMinor: 200_000, // $2,000.00 in cents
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

  // Exact Đà Lạt 11/2026 seed data matching TDD 6.3 & R-1.4!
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
    // Tokyo USD expenses (cents)
    {
      id: 'exp-t1',
      projectId: 'p-tokyo',
      spentOn: '2026-10-11',
      title: 'Shinkansen Tickets (3 pax)',
      category: 'Di chuyển',
      amountMinor: 42_000, // $420.00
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
      amountMinor: 18_550, // $185.50
      payerId: 'u-phuong',
      participantIds: ['u-sanh', 'u-son', 'u-phuong'],
      attachments: [],
      createdBy: 'u-phuong',
      lockedAt: null,
      clientRequestId: 'seed-exp-t2',
      createdAt: daysAgo(14),
      updatedAt: daysAgo(14),
    },
    // Ended Team building Q3 locked expenses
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

  // Exact R-1.4 Fund Transactions for Đà Lạt 11/2026: 4,000,000 VND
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

  // Team building Q3 is already settled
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

function loadDb(): DatabaseSchema {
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

let db: DatabaseSchema = loadDb();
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

function saveDb() {
  if (isSupabaseEnabled()) {
    enqueueSupabaseSync({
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

// SSE subscribers for real-time project updates (R-3.4)
type SseClient = { res: Response; userId: string };
const sseClients = new Set<SseClient>();

function broadcastEvent(payload: {
  projectId?: string;
  scope: 'project' | 'expenses' | 'fund' | 'settlement' | 'members' | 'notifications';
  actorId: string;
}) {
  const data = JSON.stringify({ ...payload, timestamp: Date.now() });
  for (const client of sseClients) {
    try {
      client.res.write(`data: ${data}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

function sendError(res: Response, status: number, code: ErrorCode, message: string, extra?: Record<string, unknown>) {
  return res.status(status).json({ error: code, message, ...extra });
}

function cleanupExpiredRecords() {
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

function sanitizeUser(u: UserProfile) {
  const { passwordHash: _pw, ...rest } = u;
  return rest;
}

async function getAuthUserFromToken(token: string): Promise<UserProfile | null> {
  if (!token) return null;
  if (isSupabaseEnabled()) {
    await ensureDbReady();
    return verifySupabaseBearerToken(token, db.users);
  }
  const sess = db.sessions[token];
  if (!sess) return null;
  // 30-day session expiration (PRD 2.2)
  if (Date.now() - new Date(sess.lastActiveAt).getTime() > 30 * 86400_000) {
    delete db.sessions[token];
    saveDb();
    return null;
  }
  sess.lastActiveAt = new Date().toISOString();
  return db.users[sess.userId] ?? null;
}

async function getAuthUser(req: Request): Promise<UserProfile | null> {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return getAuthUserFromToken(token);
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    await ensureDbReady();
    const user = await getAuthUser(req);
    if (!user) return sendError(res, 401, 'NOT_AUTHORIZED', 'Vui lòng đăng nhập');
    (req as Request & { user: UserProfile }).user = user;
    next();
  } catch (err) {
    console.error('Auth/DB middleware error:', err);
    return sendError(
      res,
      503,
      'INVALID_INPUT',
      'Không thể kết nối cơ sở dữ liệu. Hãy kiểm tra cấu hình và migration Supabase.'
    );
  }
}

function buildProjectDetail(projectId: string, viewerId: string): ProjectDetailDTO | null {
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

  // Enforce strict role visibility on returned data (PRD 4.2, TDD 5.2/6.2)
  // Admin (not treasurer, not owner) does NOT see financial details!
  // Regular member (or left/removed member) only sees expenses they paid or participate in, their own fund tx, and their own balance row!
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
          .map((jr) => ({
            ...jr,
            displayName: db.users[jr.userId]?.displayName ?? 'Thành viên',
            email: db.users[jr.userId]?.email ?? '',
          }))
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

function addLog(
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // SSE Realtime Endpoint
  app.get('/api/events', async (req, res) => {
    try {
      const token = String(req.query.token || '');
      const user = await getAuthUserFromToken(token);
      if (!user) return res.status(401).end();

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ scope: 'connected' })}\n\n`);
      const client: SseClient = { res, userId: user.id };
      sseClients.add(client);
      req.on('close', () => sseClients.delete(client));
    } catch {
      res.status(401).end();
    }
  });

  // -------- AUTH ROUTES --------
  app.get('/api/auth/config', async (_req, res) => {
    const supabaseEnabled = isSupabaseEnabled();
    if (!supabaseEnabled) {
      return res.json({
        supabaseEnabled: false,
        providers: { email: true, google: true, facebook: true },
      });
    }
    const providers = await getSupabaseEnabledProviders();
    res.json({ supabaseEnabled: true, providers });
  });

  app.post('/api/auth/quick-demo', (_req, res, next) => {
    if (isSupabaseEnabled()) {
      return sendError(
        res,
        403,
        'NOT_AUTHORIZED',
        'Đăng nhập mẫu bị tắt khi đang kết nối Supabase Auth.'
      );
    }
    next();
  }, (req, res) => {
    const { userId } = req.body as { userId: string };
    const user = db.users[userId];
    if (!user || user.deletedAt) return sendError(res, 404, 'INVALID_CREDENTIALS', 'Tài khoản không tồn tại');
    const token = crypto.randomUUID();
    const now = new Date().toISOString();
    db.sessions[token] = { token, userId: user.id, createdAt: now, lastActiveAt: now };
    saveDb();
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/oauth-url', async (req, res) => {
    if (!isSupabaseEnabled()) {
      return sendError(res, 400, 'INVALID_INPUT', 'Supabase Auth chưa được cấu hình');
    }
    const { provider } = req.body as { provider: 'google' | 'facebook' };
    if (provider !== 'google' && provider !== 'facebook') {
      return sendError(res, 400, 'INVALID_INPUT', 'Phương thức OAuth không hợp lệ');
    }
    try {
      const baseOrigin =
        process.env.APP_URL?.trim().replace(/\/$/, '') ||
        `${req.protocol}://${req.get('host')}`;
      const redirectTo = `${baseOrigin}/api/auth/oauth-callback`;
      const url = await getSupabaseOAuthUrl(provider, redirectTo);
      res.json({ url });
    } catch (err) {
      return sendError(
        res,
        400,
        'INVALID_INPUT',
        err instanceof Error ? err.message : 'Không khởi tạo được OAuth'
      );
    }
  });

  app.get(['/api/auth/oauth-callback', '/api/auth/oauth-callback/'], (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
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
    window.opener.postMessage({ type: 'splitfun-oauth', accessToken: accessToken, code: code, error: error }, '*');
    window.close();
  } else {
    window.location.replace('/');
  }
})();
</script>
</body>
</html>`);
  });

  app.post('/api/auth/oauth-exchange', async (req, res) => {
    if (!isSupabaseEnabled()) {
      return sendError(res, 400, 'INVALID_INPUT', 'Supabase Auth chưa được cấu hình');
    }
    const { accessToken, code } = req.body as { accessToken?: string; code?: string };
    try {
      await ensureDbReady();
      const result = await exchangeSupabaseOAuth({ accessToken, code }, db.users);
      saveDb();
      res.json({ token: result.token, user: sanitizeUser(result.user) });
    } catch (err) {
      return sendError(
        res,
        401,
        'INVALID_CREDENTIALS',
        err instanceof Error ? err.message : 'Đăng nhập OAuth thất bại'
      );
    }
  });

  app.post('/api/auth/oauth', (req, res) => {
    if (isSupabaseEnabled()) {
      return sendError(
        res,
        400,
        'INVALID_INPUT',
        'Vui lòng dùng luồng OAuth qua /api/auth/oauth-url khi kết nối Supabase'
      );
    }
    const { provider, email, displayName } = req.body as {
      provider: AuthProvider;
      email?: string;
      displayName?: string;
    };
    if (provider !== 'google' && provider !== 'facebook') {
      return sendError(res, 400, 'INVALID_INPUT', 'Phương thức OAuth không hợp lệ');
    }
    const normalizedEmail = (email || `${provider}.user@splitfun.vn`).toLowerCase().trim();
    let user = Object.values(db.users).find((u) => u.email.toLowerCase() === normalizedEmail);
    if (user && user.provider !== provider) {
      return sendError(
        res,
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
    saveDb();
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body as { email: string; password: string };
    const norm = (email || '').toLowerCase().trim();

    if (isSupabaseEnabled()) {
      try {
        await ensureDbReady();
        const result = await signInWithSupabaseEmail(norm, password || '', db.users);
        saveDb();
        return res.json({ token: result.token, user: sanitizeUser(result.user) });
      } catch (err) {
        return sendError(
          res,
          401,
          'INVALID_CREDENTIALS',
          err instanceof Error ? err.message : 'Email hoặc mật khẩu không đúng'
        );
      }
    }

    const user = Object.values(db.users).find((u) => u.email.toLowerCase() === norm && !u.deletedAt);
    if (!user) return sendError(res, 401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
    if (user.provider !== 'email') {
      return sendError(
        res,
        400,
        'AUTH_PROVIDER_MISMATCH',
        `Tài khoản dùng đăng nhập ${user.provider.toUpperCase()}.`
      );
    }
    if (user.failedAttempts >= 10) {
      return sendError(
        res,
        423,
        'ACCOUNT_LOCKED',
        'Tài khoản đã bị khóa sau 10 lần nhập sai. Vui lòng mở khóa bằng OTP email.'
      );
    }
    if (user.passwordHash !== hashPassword(password || '')) {
      user.failedAttempts += 1;
      saveDb();
      if (user.failedAttempts >= 10) {
        return sendError(
          res,
          423,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa sau 10 lần nhập sai. Vui lòng mở khóa bằng OTP email.'
        );
      }
      return sendError(
        res,
        401,
        'INVALID_CREDENTIALS',
        `Email hoặc mật khẩu không đúng (còn ${10 - user.failedAttempts} lần thử)`
      );
    }
    user.failedAttempts = 0;
    const token = crypto.randomUUID();
    const now = new Date().toISOString();
    db.sessions[token] = { token, userId: user.id, createdAt: now, lastActiveAt: now };
    saveDb();
    res.json({ token, user: sanitizeUser(user) });
  });

  app.post('/api/auth/register', async (req, res) => {
    const { email, password, displayName } = req.body as {
      email: string;
      password: string;
      displayName: string;
    };
    const norm = (email || '').toLowerCase().trim();
    if (!norm || !norm.includes('@')) {
      return sendError(res, 400, 'INVALID_INPUT', 'Email không hợp lệ');
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password || '')) {
      return sendError(
        res,
        400,
        'INVALID_INPUT',
        'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số'
      );
    }

    if (isSupabaseEnabled()) {
      try {
        await ensureDbReady();
        const result = await signUpWithSupabaseEmail(
          norm,
          password,
          displayName?.trim() || norm.split('@')[0],
          db.users
        );
        saveDb();
        if (result.token && result.user) {
          return res.json({ ok: true, token: result.token, user: sanitizeUser(result.user) });
        }
        return res.json({ ok: true, emailSent: true });
      } catch (err) {
        return sendError(
          res,
          400,
          'INVALID_INPUT',
          err instanceof Error ? err.message : 'Không thể đăng ký tài khoản'
        );
      }
    }

    if (Object.values(db.users).some((u) => u.email.toLowerCase() === norm && !u.deletedAt)) {
      return sendError(res, 409, 'INVALID_INPUT', 'Email đã tồn tại');
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    db.otps[norm] = {
      email: norm,
      code,
      purpose: 'register',
      pendingUser: {
        displayName: displayName?.trim() || norm.split('@')[0],
        passwordHash: hashPassword(password),
      },
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
    saveDb();
    res.json({ ok: true, demoOtp: code });
  });

  app.post('/api/auth/request-otp', async (req, res) => {
    const { email, purpose } = req.body as { email: string; purpose: 'forgot' | 'unlock' };
    const norm = (email || '').toLowerCase().trim();

    if (isSupabaseEnabled()) {
      try {
        await requestSupabaseOtp(norm, purpose || 'forgot');
        return res.json({ ok: true, emailSent: true });
      } catch (err) {
        return sendError(
          res,
          400,
          'INVALID_INPUT',
          err instanceof Error ? err.message : 'Không thể gửi email xác thực'
        );
      }
    }

    const user = Object.values(db.users).find((u) => u.email.toLowerCase() === norm && !u.deletedAt);
    if (!user) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy tài khoản với email này');
    const code = String(Math.floor(100000 + Math.random() * 900000));
    db.otps[norm] = {
      email: norm,
      code,
      purpose: purpose || 'forgot',
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
    saveDb();
    res.json({ ok: true, demoOtp: code });
  });

  app.post('/api/auth/verify-otp', async (req, res) => {
    const { email, code, newPassword } = req.body as {
      email: string;
      code: string;
      newPassword?: string;
    };
    const norm = (email || '').toLowerCase().trim();

    if (isSupabaseEnabled()) {
      if (newPassword && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(newPassword)) {
        return sendError(
          res,
          400,
          'INVALID_INPUT',
          'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số'
        );
      }
      try {
        await ensureDbReady();
        const result = await verifySupabaseOtp(norm, code, db.users, newPassword);
        saveDb();
        return res.json({ token: result.token, user: sanitizeUser(result.user) });
      } catch (err) {
        return sendError(
          res,
          400,
          'INVALID_OTP',
          err instanceof Error ? err.message : 'Mã OTP không đúng hoặc đã hết hạn'
        );
      }
    }

    const otp = db.otps[norm];
    if (!otp || otp.code !== code || new Date(otp.expiresAt).getTime() < Date.now()) {
      return sendError(res, 400, 'INVALID_OTP', 'Mã OTP không đúng hoặc đã hết hạn');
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
      if (!user) return sendError(res, 404, 'INVALID_INPUT', 'Tài khoản không tồn tại');
      user.failedAttempts = 0;
      user.lockedUntil = null;
      if (newPassword) {
        if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(newPassword)) {
          return sendError(
            res,
            400,
            'INVALID_INPUT',
            'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số'
          );
        }
        user.passwordHash = hashPassword(newPassword);
      }
    }
    delete db.otps[norm];
    const token = crypto.randomUUID();
    const now = new Date().toISOString();
    db.sessions[token] = { token, userId: user.id, createdAt: now, lastActiveAt: now };
    saveDb();
    res.json({ token, user: sanitizeUser(user) });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    res.json({ user: sanitizeUser(user) });
  });

  app.post('/api/auth/logout', requireAuth, async (req, res) => {
    const token = req.headers.authorization!.slice(7).trim();
    if (isSupabaseEnabled()) {
      await signOutSupabaseUser(token, 'local');
      return res.json({ ok: true });
    }
    delete db.sessions[token];
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/auth/logout-all', requireAuth, async (req, res) => {
    const token = req.headers.authorization!.slice(7).trim();
    if (isSupabaseEnabled()) {
      await signOutSupabaseUser(token, 'global');
      return res.json({ ok: true });
    }
    const user = (req as Request & { user: UserProfile }).user;
    for (const [tk, s] of Object.entries(db.sessions)) {
      if (s.userId === user.id) delete db.sessions[tk];
    }
    saveDb();
    res.json({ ok: true });
  });

  // -------- PROFILE & ACCOUNT --------
  app.patch('/api/profile', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const { locale, theme } = req.body as { locale?: 'vi' | 'en'; theme?: 'system' | 'light' | 'dark' };
    if (locale === 'vi' || locale === 'en') user.locale = locale;
    if (theme === 'system' || theme === 'light' || theme === 'dark') user.theme = theme;
    saveDb();
    res.json({ user: sanitizeUser(user) });
  });

  app.put('/api/profile/qr', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const { qrDataUrl } = req.body as { qrDataUrl: string | null };
    if (qrDataUrl && qrDataUrl.length > 7_000_000) {
      return sendError(res, 400, 'FILE_TOO_LARGE', 'Ảnh QR vượt quá 5 MB');
    }
    user.qrDataUrl = qrDataUrl || null;
    user.qrUpdatedAt = qrDataUrl ? new Date().toISOString() : null;

    // R-3.2: Notify members who owe money to this user in unsettled projects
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

    saveDb();
    res.json({ user: sanitizeUser(user) });
  });

  app.get('/api/profile/delete-eligibility', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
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

    res.json({
      leftAllProjects: activeMemberships.length === 0,
      settledAllObligations: !hasObligations,
      notOwnerOrTreasurer: !isOwnerOrTreasurer,
      canDelete: activeMemberships.length === 0 && !hasObligations && !isOwnerOrTreasurer,
    });
  });

  app.post('/api/profile/delete', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const activeMemberships = db.members.filter(
      (m) => m.userId === user.id && m.status === 'active' && db.projects[m.projectId]
    );
    const isOwnerOrTreasurer = Object.values(db.projects).some(
      (p) => p.ownerId === user.id || p.treasurerId === user.id
    );
    if (activeMemberships.length > 0 || isOwnerOrTreasurer) {
      return sendError(
        res,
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
    saveDb();
    res.json({ ok: true });
  });

  // -------- PROJECTS --------
  app.get('/api/projects', requireAuth, (req, res) => {
    cleanupExpiredRecords();
    const user = (req as Request & { user: UserProfile }).user;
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
    res.json({ projects: result });
  });

  app.post('/api/projects', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const { name, currency, expenseLimitMinor, startDate, endDate, categories, cloneFromProjectId } =
      req.body as {
        name: string;
        currency: Currency;
        expenseLimitMinor?: number | null;
        startDate?: string | null;
        endDate?: string | null;
        categories?: string[];
        cloneFromProjectId?: string | null;
      };
    if (!name?.trim()) return sendError(res, 400, 'INVALID_INPUT', 'Nhập tên dự án');
    if (expenseLimitMinor !== null && expenseLimitMinor !== undefined && expenseLimitMinor <= 0) {
      return sendError(res, 400, 'INVALID_INPUT', 'Hạn mức phải lớn hơn 0');
    }

    let finalCats = categories?.length ? categories : [...DEFAULT_CATEGORIES];
    if (cloneFromProjectId && db.projects[cloneFromProjectId]) {
      finalCats = [...db.projects[cloneFromProjectId].categories];
    }

    const id = 'p-' + crypto.randomUUID().slice(0, 8);
    const now = new Date().toISOString();
    const project: Project = {
      id,
      name: name.trim(),
      status: 'active',
      currency: currency === 'USD' ? 'USD' : 'VND',
      expenseLimitMinor: expenseLimitMinor ?? null,
      startDate: startDate || null,
      endDate: endDate || null,
      ownerId: user.id,
      treasurerId: user.id,
      inviteToken: crypto.randomBytes(16).toString('hex'),
      inviteRevokedAt: null,
      categories: finalCats,
      deleteRequestedAt: null,
      statusBeforeDelete: null,
      fundUnreconciled: false,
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
    addLog(id, user, 'settings', 'Tạo dự án mới', project.name);
    saveDb();
    res.json({ project });
  });

  app.get('/api/projects/:id', requireAuth, (req, res) => {
    cleanupExpiredRecords();
    const user = (req as Request & { user: UserProfile }).user;
    const detail = buildProjectDetail(req.params.id, user.id);
    if (!detail) return sendError(res, 404, 'NOT_AUTHORIZED', 'Không có quyền xem dự án này');
    res.json(detail);
  });

  app.patch('/api/projects/:id/settings', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được chỉnh sửa cài đặt');
    }
    const { name, expenseLimitMinor, categories, startDate, endDate } = req.body as {
      name?: string;
      expenseLimitMinor?: number | null;
      categories?: string[];
      startDate?: string | null;
      endDate?: string | null;
    };
    if (name !== undefined && !name.trim()) {
      return sendError(res, 400, 'INVALID_INPUT', 'Tên dự án không được để trống');
    }
    if (expenseLimitMinor !== undefined && expenseLimitMinor !== null && expenseLimitMinor <= 0) {
      return sendError(res, 400, 'INVALID_INPUT', 'Hạn mức phải lớn hơn 0');
    }

    const oldLimit = project.expenseLimitMinor;
    if (name) project.name = name.trim();
    if (expenseLimitMinor !== undefined) project.expenseLimitMinor = expenseLimitMinor;
    if (categories?.length) project.categories = categories;
    if (startDate !== undefined) project.startDate = startDate;
    if (endDate !== undefined) project.endDate = endDate;
    project.updatedAt = new Date().toISOString();

    let overLimitCount = 0;
    if (project.expenseLimitMinor !== null) {
      overLimitCount = db.expenses.filter(
        (e) => e.projectId === project.id && e.amountMinor > project.expenseLimitMinor!
      ).length;
    }

    if (oldLimit !== project.expenseLimitMinor) {
      addLog(
        project.id,
        user,
        'settings',
        'Đổi hạn mức khoản chi',
        `${oldLimit ?? 'Không giới hạn'} → ${project.expenseLimitMinor ?? 'Không giới hạn'}`
      );
    } else {
      addLog(project.id, user, 'settings', 'Cập nhật cài đặt dự án', project.name);
    }

    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'project', actorId: user.id });
    res.json({ project, overLimitCount });
  });

  app.post('/api/projects/:id/status', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được đổi trạng thái');
    }
    const { status } = req.body as { status: ProjectStatus };
    if (!['preparing', 'active', 'ended'].includes(status)) {
      return sendError(res, 400, 'INVALID_INPUT', 'Trạng thái không hợp lệ');
    }
    const now = new Date().toISOString();
    project.status = status;
    project.updatedAt = now;

    // R-1.1: Lock all expenses automatically when project ends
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
    addLog(project.id, user, 'settings', 'Chuyển trạng thái dự án', labelMap[status]);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'project', actorId: user.id });
    res.json({ project });
  });

  app.post('/api/projects/:id/request-delete', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được xóa dự án');
    }
    project.statusBeforeDelete = project.status;
    project.deleteRequestedAt = new Date().toISOString();
    addLog(project.id, user, 'settings', 'Yêu cầu xóa dự án (chờ 7 ngày)', project.name);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'project', actorId: user.id });
    res.json({ project });
  });

  app.post('/api/projects/:id/restore-delete', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được khôi phục dự án');
    }
    if (project.statusBeforeDelete) project.status = project.statusBeforeDelete;
    project.deleteRequestedAt = null;
    project.statusBeforeDelete = null;
    addLog(project.id, user, 'settings', 'Khôi phục dự án từ trạng thái chờ xóa', project.name);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'project', actorId: user.id });
    res.json({ project });
  });

  // -------- BACKUPS (max 5, financial data only) --------
  app.post('/api/projects/:id/backups', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được sao lưu');
    }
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
      label: req.body?.label || `Sao lưu thủ công`,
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
    addLog(project.id, user, 'settings', 'Tạo bản sao lưu tài chính', bk.label);
    saveDb();
    res.json({ backup: bk });
  });

  app.post('/api/projects/:id/backups/:backupId/restore', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được khôi phục');
    }
    const bk = db.backups.find((b) => b.id === req.params.backupId && b.projectId === project.id);
    if (!bk) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy bản sao lưu');

    // Overwrite ONLY financial data (expenses, fundTransactions, settlementPayments)
    db.expenses = db.expenses
      .filter((e) => e.projectId !== project.id)
      .concat(JSON.parse(JSON.stringify(bk.payload.expenses)));
    db.fundTransactions = db.fundTransactions
      .filter((f) => f.projectId !== project.id)
      .concat(JSON.parse(JSON.stringify(bk.payload.fundTransactions)));
    db.settlementPayments = db.settlementPayments
      .filter((s) => s.projectId !== project.id)
      .concat(JSON.parse(JSON.stringify(bk.payload.settlementPayments)));

    addLog(project.id, user, 'settings', 'Khôi phục dữ liệu tài chính từ sao lưu', bk.label);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'project', actorId: user.id });
    res.json({ ok: true });
  });

  // -------- INVITE QR & JOIN REQUESTS --------
  app.get('/api/join/:token', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const proj = Object.values(db.projects).find(
      (p) => p.inviteToken === req.params.token && !p.inviteRevokedAt && !p.deleteRequestedAt
    );
    if (!proj) {
      return sendError(res, 404, 'INVALID_TOKEN', 'Mã mời không hợp lệ hoặc đã bị thu hồi');
    }
    const owner = db.users[proj.ownerId];
    const memberCount = db.members.filter((m) => m.projectId === proj.id && m.status === 'active').length;
    const existingMember = db.members.find((m) => m.projectId === proj.id && m.userId === user.id);
    const pendingReq = db.joinRequests.find(
      (jr) => jr.projectId === proj.id && jr.userId === user.id && jr.status === 'pending'
    );
    res.json({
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

  app.post('/api/join/:token', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const proj = Object.values(db.projects).find(
      (p) => p.inviteToken === req.params.token && !p.inviteRevokedAt && !p.deleteRequestedAt
    );
    if (!proj) {
      return sendError(res, 404, 'INVALID_TOKEN', 'Mã mời không hợp lệ hoặc đã bị thu hồi');
    }
    if (proj.status === 'ended') {
      return sendError(res, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không nhận thêm thành viên');
    }
    const existingMember = db.members.find(
      (m) => m.projectId === proj.id && m.userId === user.id && m.status === 'active'
    );
    if (existingMember) {
      return sendError(res, 400, 'DUPLICATE_JOIN_REQUEST', 'Bạn đã là thành viên của dự án này');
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
        user.id,
        'join_reviewed',
        'Yêu cầu trùng lặp',
        `Yêu cầu tham gia ${proj.name} của bạn đang chờ duyệt.`,
        proj.id
      );
      saveDb();
      return sendError(
        res,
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

    // Notify Owner & Admins
    for (const m of db.members) {
      if (m.projectId === proj.id && m.status === 'active' && (m.role === 'owner' || m.role === 'admin')) {
        addNotification(
          m.userId,
          'join_request',
          `Yêu cầu tham gia ${proj.name}`,
          `${user.displayName} muốn tham gia dự án.`,
          proj.id,
          'members'
        );
      }
    }
    saveDb();
    broadcastEvent({ projectId: proj.id, scope: 'members', actorId: user.id });
    res.json({ joinRequest: jr });
  });

  app.post('/api/projects/:id/invite/regenerate', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được tạo lại mã QR');
    }
    project.inviteToken = crypto.randomBytes(16).toString('hex');
    project.inviteRevokedAt = null;
    addLog(project.id, user, 'member', 'Tạo mã QR mời mới', project.name);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'members', actorId: user.id });
    res.json({ inviteToken: project.inviteToken });
  });

  app.post('/api/projects/:id/invite/revoke', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được thu hồi mã QR');
    }
    project.inviteRevokedAt = new Date().toISOString();
    addLog(project.id, user, 'member', 'Thu hồi mã QR mời', project.name);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'members', actorId: user.id });
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/join-requests/:reqId/review', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project) return sendError(res, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
    const actorMem = db.members.find((m) => m.projectId === project.id && m.userId === user.id && m.status === 'active');
    if (!actorMem || (actorMem.role !== 'owner' && actorMem.role !== 'admin')) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án hoặc Quản trị viên được duyệt');
    }
    const jr = db.joinRequests.find((x) => x.id === req.params.reqId && x.projectId === project.id);
    if (!jr) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy yêu cầu');
    if (jr.status !== 'pending') {
      return sendError(res, 409, 'ALREADY_PROCESSED', 'Yêu cầu này đã được xử lý trước đó');
    }
    const { decision } = req.body as { decision: 'approve' | 'reject' };
    if (decision === 'approve' && project.status === 'ended') {
      return sendError(res, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không thể thêm thành viên');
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
      addLog(project.id, user, 'member', 'Duyệt yêu cầu tham gia', targetUser?.displayName ?? jr.userId);
      addNotification(
        jr.userId,
        'join_reviewed',
        `Đã được duyệt vào ${project.name}`,
        `${user.displayName} đã duyệt yêu cầu tham gia dự án của bạn.`,
        project.id,
        'dash'
      );
    } else {
      addLog(project.id, user, 'member', 'Từ chối yêu cầu tham gia', targetUser?.displayName ?? jr.userId);
      addNotification(
        jr.userId,
        'join_reviewed',
        `Yêu cầu tham gia bị từ chối`,
        `Yêu cầu tham gia ${project.name} chưa được chấp thuận.`,
        project.id
      );
    }

    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'members', actorId: user.id });
    res.json({ ok: true });
  });

  // -------- MEMBERS & ROLES --------
  app.patch('/api/projects/:id/members/:memberId/role', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được phân quyền');
    }
    const target = db.members.find(
      (m) => m.projectId === project.id && m.userId === req.params.memberId && m.status === 'active'
    );
    if (!target || target.role === 'owner') {
      return sendError(res, 400, 'INVALID_INPUT', 'Không thể thay đổi vai trò thành viên này');
    }
    const { role } = req.body as { role: 'admin' | 'member' };
    if (role !== 'admin' && role !== 'member') {
      return sendError(res, 400, 'INVALID_INPUT', 'Vai trò không hợp lệ');
    }
    target.role = role;
    const targetName = db.users[target.userId]?.displayName ?? target.userId;
    addLog(
      project.id,
      user,
      'role',
      'Đổi vai trò thành viên',
      `${targetName} → ${role === 'admin' ? 'Quản trị viên' : 'Thành viên'}`
    );
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'members', actorId: user.id });
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/members/:memberId/remove', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project) return sendError(res, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
    const isSelfLeave = req.params.memberId === user.id;
    if (!isSelfLeave && project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được xóa thành viên khác');
    }

    const targetId = req.params.memberId;
    if (targetId === project.ownerId) {
      return sendError(res, 400, 'MEMBER_HAS_OBLIGATIONS', 'Chủ dự án cần chuyển quyền sở hữu trước khi rời');
    }
    const pendingHandover = db.handovers.find((h) => h.projectId === project.id && h.status === 'pending');
    if (
      targetId === project.treasurerId ||
      (pendingHandover && (pendingHandover.fromUserId === targetId || pendingHandover.toUserId === targetId))
    ) {
      return sendError(
        res,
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
      return sendError(
        res,
        400,
        'MEMBER_HAS_OBLIGATIONS',
        `Còn nghĩa vụ tài chính chưa quyết toán (${Math.abs(bal.netFinalMinor)})`,
        { remainingMinor: bal.netFinalMinor }
      );
    }

    const target = projMembers.find((m) => m.userId === targetId);
    if (!target) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy thành viên');
    target.status = isSelfLeave ? 'left' : 'removed';
    target.leftAt = new Date().toISOString();

    const targetName = db.users[targetId]?.displayName ?? targetId;
    addLog(project.id, user, 'member', isSelfLeave ? 'Rời dự án' : 'Xóa thành viên', targetName);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'members', actorId: user.id });
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/transfer-ownership', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được chuyển quyền sở hữu');
    }
    const { newOwnerId } = req.body as { newOwnerId: string };
    const newOwnerMem = db.members.find(
      (m) => m.projectId === project.id && m.userId === newOwnerId && m.status === 'active'
    );
    const oldOwnerMem = db.members.find((m) => m.projectId === project.id && m.userId === user.id);
    if (!newOwnerMem || !oldOwnerMem || newOwnerId === user.id) {
      return sendError(res, 400, 'INVALID_INPUT', 'Thành viên nhận quyền không hợp lệ');
    }
    oldOwnerMem.role = 'admin';
    newOwnerMem.role = 'owner';
    project.ownerId = newOwnerId;
    const newName = db.users[newOwnerId]?.displayName ?? newOwnerId;
    addLog(project.id, user, 'role', 'Chuyển quyền sở hữu dự án', `${user.displayName} → ${newName}`);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'members', actorId: user.id });
    res.json({ ok: true, stillTreasurer: project.treasurerId === user.id });
  });

  // -------- MEMBER QR VIEW (only for active/left members in shared project) --------
  app.get('/api/projects/:id/members/:memberId/qr', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const viewer = db.members.find((m) => m.projectId === req.params.id && m.userId === user.id);
    const target = db.members.find((m) => m.projectId === req.params.id && m.userId === req.params.memberId);
    if (!viewer || !target) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền xem QR thành viên này');
    }
    const targetUser = db.users[req.params.memberId];
    res.json({
      displayName: targetUser?.deletedAt ? 'Thành viên đã xóa tài khoản' : targetUser?.displayName ?? 'Thành viên',
      qrDataUrl: targetUser?.qrDataUrl ?? null,
      qrUpdatedAt: targetUser?.qrUpdatedAt ?? null,
    });
  });

  // -------- EXPENSES --------
  app.post('/api/projects/:id/expenses', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project) return sendError(res, 404, 'NOT_AUTHORIZED', 'Dự án không tồn tại');
    const mem = db.members.find((m) => m.projectId === project.id && m.userId === user.id && m.status === 'active');
    if (!mem) return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền thêm khoản chi');
    if (project.status === 'ended') {
      return sendError(res, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không thể thêm khoản chi');
    }

    const { spentOn, title, category, amountMinor, payerId, participantIds, attachments, clientRequestId } =
      req.body as Omit<Expense, 'id' | 'projectId' | 'createdBy' | 'lockedAt' | 'createdAt' | 'updatedAt'>;

    // R-2.1 Idempotency check
    if (clientRequestId) {
      const existing = db.expenses.find(
        (e) => e.projectId === project.id && e.createdBy === user.id && e.clientRequestId === clientRequestId
      );
      if (existing) return res.json({ expense: existing, deduplicated: true });
    }

    if (!title?.trim()) return sendError(res, 400, 'INVALID_INPUT', 'Nhập nội dung khoản chi');
    if (!amountMinor || amountMinor <= 0) {
      return sendError(res, 400, 'INVALID_INPUT', 'Số tiền phải lớn hơn 0');
    }
    if (project.expenseLimitMinor !== null && amountMinor > project.expenseLimitMinor) {
      return sendError(res, 400, 'EXPENSE_OVER_LIMIT', 'Số tiền vượt hạn mức mỗi khoản chi');
    }
    if (!participantIds?.length) {
      return sendError(res, 400, 'NO_PARTICIPANTS', 'Chọn ít nhất một người chịu khoản chi');
    }
    if (!participantIds.includes(payerId)) {
      return sendError(
        res,
        400,
        'PAYER_NOT_IN_PARTICIPANTS',
        'Người thanh toán phải nằm trong danh sách chịu chi'
      );
    }
    // R-2.2: Payer & participants of NEW expense must be active members
    const activeIds = new Set(
      db.members.filter((m) => m.projectId === project.id && m.status === 'active').map((m) => m.userId)
    );
    if (!activeIds.has(payerId) || participantIds.some((pid) => !activeIds.has(pid))) {
      return sendError(res, 400, 'INVALID_INPUT', 'Chỉ có thể chọn thành viên đang hoạt động');
    }
    if (attachments && attachments.length > 3) {
      return sendError(res, 400, 'ATTACHMENT_LIMIT', 'Tối đa 3 ảnh chứng từ cho mỗi khoản chi');
    }

    const now = new Date().toISOString();
    const exp: Expense = {
      id: 'exp-' + crypto.randomUUID().slice(0, 8),
      projectId: project.id,
      spentOn: spentOn || now.slice(0, 10),
      title: title.trim(),
      category: category || project.categories[0] || 'Chi phí khác',
      amountMinor: Math.round(amountMinor),
      payerId,
      participantIds: Array.from(new Set(participantIds)),
      attachments: attachments ?? [],
      createdBy: user.id,
      lockedAt: null,
      clientRequestId: clientRequestId || crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };

    db.expenses.push(exp);
    project.updatedAt = now;
    addLog(project.id, user, 'expense', 'Thêm khoản chi', `${exp.title} (${exp.amountMinor})`);

    // Notify participants
    for (const pid of exp.participantIds) {
      if (pid !== user.id) {
        addNotification(
          pid,
          'expense_added',
          `Khoản chi mới: ${exp.title}`,
          `${user.displayName} vừa thêm khoản chi trong ${project.name}.`,
          project.id,
          'expenses'
        );
      }
    }

    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'expenses', actorId: user.id });
    res.json({ expense: exp });
  });

  app.put('/api/projects/:id/expenses/:expId', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    const exp = db.expenses.find((e) => e.id === req.params.expId && e.projectId === req.params.id);
    if (!project || !exp) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy khoản chi');

    const mem = db.members.find((m) => m.projectId === project.id && m.userId === user.id && m.status === 'active');
    const isTreasurer = project.treasurerId === user.id;
    const canEdit = mem && (isTreasurer || exp.createdBy === user.id);
    if (!canEdit) return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền sửa khoản chi này');

    if (project.status === 'ended') {
      return sendError(res, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, không thể sửa khoản chi');
    }
    if (exp.lockedAt) {
      return sendError(res, 400, 'EXPENSE_LOCKED', 'Khoản chi đã khóa, cần Chủ dự án mở khóa trước');
    }

    const { spentOn, title, category, amountMinor, payerId, participantIds, attachments } = req.body;
    if (!title?.trim()) return sendError(res, 400, 'INVALID_INPUT', 'Nhập nội dung khoản chi');
    if (!amountMinor || amountMinor <= 0) {
      return sendError(res, 400, 'INVALID_INPUT', 'Số tiền phải lớn hơn 0');
    }
    // R-2.3: Reject ONLY if new amount > limit AND new amount > old amount
    if (
      project.expenseLimitMinor !== null &&
      amountMinor > project.expenseLimitMinor &&
      amountMinor > exp.amountMinor
    ) {
      return sendError(
        res,
        400,
        'EXPENSE_OVER_LIMIT',
        'Không thể tăng số tiền vượt hạn mức hiện tại'
      );
    }
    if (!participantIds?.length) {
      return sendError(res, 400, 'NO_PARTICIPANTS', 'Chọn ít nhất một người chịu khoản chi');
    }
    if (!participantIds.includes(payerId)) {
      return sendError(
        res,
        400,
        'PAYER_NOT_IN_PARTICIPANTS',
        'Người thanh toán phải nằm trong danh sách chịu chi'
      );
    }
    // R-2.2: Newly added participants must be active; previously included inactive ones may remain
    const activeIds = new Set(
      db.members.filter((m) => m.projectId === project.id && m.status === 'active').map((m) => m.userId)
    );
    const oldSet = new Set(exp.participantIds);
    for (const pid of participantIds) {
      if (!oldSet.has(pid) && !activeIds.has(pid)) {
        return sendError(res, 400, 'INVALID_INPUT', 'Không thể thêm thành viên đã rời dự án');
      }
    }
    if (attachments && attachments.length > 3) {
      return sendError(res, 400, 'ATTACHMENT_LIMIT', 'Tối đa 3 ảnh chứng từ');
    }

    exp.spentOn = spentOn || exp.spentOn;
    exp.title = title.trim();
    exp.category = category || exp.category;
    exp.amountMinor = Math.round(amountMinor);
    exp.payerId = payerId;
    exp.participantIds = Array.from(new Set(participantIds));
    if (attachments !== undefined) exp.attachments = attachments;
    exp.updatedAt = new Date().toISOString();
    project.updatedAt = exp.updatedAt;

    addLog(project.id, user, 'expense', 'Sửa khoản chi', exp.title);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'expenses', actorId: user.id });
    res.json({ expense: exp });
  });

  app.delete('/api/projects/:id/expenses/:expId', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    const exp = db.expenses.find((e) => e.id === req.params.expId && e.projectId === req.params.id);
    if (!project || !exp) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy khoản chi');

    const mem = db.members.find((m) => m.projectId === project.id && m.userId === user.id && m.status === 'active');
    const isTreasurer = project.treasurerId === user.id;
    const canDel = mem && (isTreasurer || exp.createdBy === user.id);
    if (!canDel) return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền xóa khoản chi này');

    if (project.status === 'ended') {
      return sendError(res, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc');
    }
    if (exp.lockedAt) {
      return sendError(res, 400, 'EXPENSE_LOCKED', 'Khoản chi đã khóa');
    }

    db.expenses = db.expenses.filter((e) => e.id !== exp.id);
    project.updatedAt = new Date().toISOString();
    addLog(project.id, user, 'expense', 'Xóa khoản chi', exp.title);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'expenses', actorId: user.id });
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/expenses/:expId/unlock', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    const exp = db.expenses.find((e) => e.id === req.params.expId && e.projectId === req.params.id);
    if (!project || !exp) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy khoản chi');
    if (project.ownerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án được mở khóa khoản chi');
    }
    exp.lockedAt = null;
    addLog(project.id, user, 'expense', 'Mở khóa khoản chi', exp.title);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'expenses', actorId: user.id });
    res.json({ expense: exp });
  });

  // -------- FUND TRANSACTIONS --------
  app.post('/api/projects/:id/fund', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project) return sendError(res, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
    if (project.treasurerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ được ghi nhận giao dịch quỹ');
    }
    if (project.status === 'ended') {
      return sendError(res, 400, 'PROJECT_ENDED', 'Dự án đã kết thúc, quỹ đã bị khóa');
    }
    const pendingHandover = db.handovers.find((h) => h.projectId === project.id && h.status === 'pending');
    if (pendingHandover) {
      return sendError(
        res,
        409,
        'HANDOVER_IN_PROGRESS',
        'Quỹ đang tạm khóa vì đang trong quá trình bàn giao Thủ quỹ'
      );
    }

    const { kind, memberId, amountMinor, note, attachmentDataUrl, clientRequestId } = req.body as {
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
      if (existing) return res.json({ transaction: existing, deduplicated: true });
    }

    if (!['advance', 'deposit', 'refund'].includes(kind)) {
      return sendError(res, 400, 'INVALID_INPUT', 'Loại giao dịch không hợp lệ');
    }
    if (!amountMinor || amountMinor <= 0) {
      return sendError(res, 400, 'INVALID_INPUT', 'Số tiền phải lớn hơn 0');
    }
    if (!note?.trim()) {
      return sendError(res, 400, 'INVALID_INPUT', 'Ghi chú là bắt buộc cho mọi giao dịch quỹ');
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
    addLog(project.id, user, 'fund', `Ghi nhận ${kindLabel}`, `${memberName} · ${ft.note}`);
    addNotification(
      memberId,
      'payment_confirmed',
      `Thủ quỹ ghi nhận ${kindLabel}`,
      `${user.displayName} đã ghi nhận giao dịch ${kindLabel} trong ${project.name}: ${ft.note}`,
      project.id,
      'fund'
    );

    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'fund', actorId: user.id });
    res.json({ transaction: ft });
  });

  // -------- SETTLEMENT --------
  app.post('/api/projects/:id/settlement/confirm', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project) return sendError(res, 404, 'INVALID_INPUT', 'Dự án không tồn tại');
    if (project.treasurerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ được xác nhận thanh toán');
    }

    const { memberId } = req.body as { memberId: string };
    // R-1.3: Reject confirming treasurer's own row
    if (memberId === project.treasurerId) {
      return sendError(
        res,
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
    if (!bal) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy thành viên');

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

    // Lock all current expenses used in settlement (PRD 5.6)
    for (const e of projExpenses) {
      if (!e.lockedAt) e.lockedAt = now;
    }

    addLog(project.id, user, 'settlement', 'Xác nhận thanh toán quyết toán', bal.displayName);
    addNotification(
      memberId,
      'payment_confirmed',
      `Đã xác nhận thanh toán (${project.name})`,
      `Thủ quỹ ${user.displayName} đã xác nhận trạng thái Đã thanh toán cho bạn.`,
      project.id,
      'settlement'
    );

    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'settlement', actorId: user.id });
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/settlement/remind', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.treasurerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ được gửi nhắc thanh toán');
    }
    const { memberId } = req.body as { memberId: string };
    const target = db.users[memberId];
    if (!target) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy thành viên');

    addNotification(
      memberId,
      'payment_reminder',
      `Nhắc quyết toán: ${project.name}`,
      `Thủ quỹ ${user.displayName} nhắc bạn kiểm tra và hoàn tất thanh toán quyết toán.`,
      project.id,
      'settlement'
    );
    addLog(project.id, user, 'settlement', 'Gửi nhắc thanh toán', target.displayName);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'notifications', actorId: user.id });
    res.json({ ok: true });
  });

  // -------- TREASURER HANDOVER (R-1.5) --------
  app.post('/api/projects/:id/handover/start', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || (project.ownerId !== user.id && project.treasurerId !== user.id)) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền khởi tạo bàn giao');
    }
    const existing = db.handovers.find((h) => h.projectId === project.id && h.status === 'pending');
    if (existing) {
      return sendError(res, 409, 'HANDOVER_IN_PROGRESS', 'Đang có phiên bàn giao chưa hoàn tất');
    }
    const { toUserId } = req.body as { toUserId: string };
    const target = db.members.find(
      (m) => m.projectId === project.id && m.userId === toUserId && m.status === 'active'
    );
    if (!target || toUserId === project.treasurerId) {
      return sendError(res, 400, 'INVALID_INPUT', 'Thủ quỹ mới không hợp lệ');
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
      toUserId,
      'handover',
      `Bàn giao Thủ quỹ (${project.name})`,
      `${db.users[project.treasurerId]?.displayName ?? 'Thủ quỹ'} đã bắt đầu bàn giao vai trò Thủ quỹ cho bạn.`,
      project.id,
      'handover'
    );
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'project', actorId: user.id });
    res.json({ handover });
  });

  app.post('/api/projects/:id/handover/:handoverId/step', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    const h = db.handovers.find(
      (x) => x.id === req.params.handoverId && x.projectId === req.params.id && x.status === 'pending'
    );
    if (!project || !h) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy phiên bàn giao');

    const { action } = req.body as { action: 'reconcile' | 'confirm_old' | 'confirm_new' | 'cancel' };
    const now = new Date().toISOString();

    if (action === 'cancel') {
      if (user.id !== project.ownerId && user.id !== h.fromUserId) {
        return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền hủy bàn giao');
      }
      h.status = 'cancelled';
      addLog(project.id, user, 'handover', 'Hủy bàn giao Thủ quỹ', db.users[h.toUserId]?.displayName ?? '');
    } else if (action === 'reconcile') {
      if (user.id !== h.fromUserId && user.id !== h.toUserId && user.id !== project.ownerId) {
        return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền đối chiếu');
      }
      h.reconciledAt = now;
    } else if (action === 'confirm_old') {
      if (user.id !== h.fromUserId && user.id !== project.ownerId) {
        return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ cũ xác nhận bàn giao');
      }
      if (!h.reconciledAt) return sendError(res, 400, 'INVALID_INPUT', 'Cần đối chiếu số dư trước');
      h.fromConfirmedAt = now;
    } else if (action === 'confirm_new') {
      if (user.id !== h.toUserId && user.id !== project.ownerId) {
        return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ mới xác nhận tiếp nhận');
      }
      if (!h.fromConfirmedAt) {
        return sendError(res, 400, 'INVALID_INPUT', 'Thủ quỹ cũ chưa xác nhận bàn giao');
      }
      h.toConfirmedAt = now;
      h.status = 'completed';
      project.treasurerId = h.toUserId;
      project.fundUnreconciled = false;
      const newName = db.users[h.toUserId]?.displayName ?? h.toUserId;
      const oldName = db.users[h.fromUserId]?.displayName ?? h.fromUserId;
      addLog(project.id, user, 'handover', 'Hoàn tất bàn giao Thủ quỹ', `${oldName} → ${newName}`);
      addNotification(
        h.fromUserId,
        'handover',
        `Bàn giao Thủ quỹ hoàn tất (${project.name})`,
        `${newName} đã tiếp nhận vai trò Thủ quỹ.`,
        project.id,
        'handover'
      );
    }

    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'project', actorId: user.id });
    res.json({ handover: h, project });
  });

  app.post('/api/projects/:id/fund/reconcile-confirm', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || project.treasurerId !== user.id) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Thủ quỹ hiện tại xác nhận tiếp nhận quỹ');
    }
    project.fundUnreconciled = false;
    addLog(project.id, user, 'handover', 'Xác nhận đối chiếu số dư quỹ sau can thiệp quản trị', project.name);
    saveDb();
    broadcastEvent({ projectId: project.id, scope: 'fund', actorId: user.id });
    res.json({ project });
  });

  // -------- REPORT LINKS (PRD 8) --------
  app.post('/api/projects/:id/report-links', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || (project.ownerId !== user.id && project.treasurerId !== user.id)) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Chủ dự án hoặc Thủ quỹ được tạo link báo cáo');
    }
    const link: ReportLink = {
      id: 'rl-' + crypto.randomUUID().slice(0, 8),
      projectId: project.id,
      token: crypto.randomBytes(16).toString('hex'),
      createdBy: user.id,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    db.reportLinks.push(link);
    saveDb();
    res.json({ reportLink: link });
  });

  app.post('/api/projects/:id/report-links/:linkId/revoke', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const project = db.projects[req.params.id];
    if (!project || (project.ownerId !== user.id && project.treasurerId !== user.id)) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Không có quyền thu hồi link');
    }
    const rl = db.reportLinks.find((x) => x.id === req.params.linkId && x.projectId === project.id);
    if (rl) rl.revokedAt = new Date().toISOString();
    saveDb();
    res.json({ ok: true });
  });

  app.get('/api/reports/token/:token', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const rl = db.reportLinks.find((x) => x.token === req.params.token && !x.revokedAt);
    if (!rl) return sendError(res, 404, 'INVALID_TOKEN', 'Link báo cáo không hợp lệ hoặc đã thu hồi');
    const detail = buildProjectDetail(rl.projectId, user.id);
    if (!detail) {
      return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ thành viên của dự án mới xem được báo cáo này');
    }
    res.json(detail);
  });

  // -------- NOTIFICATIONS & FEEDBACK & ADMIN --------
  app.get('/api/notifications', requireAuth, (req, res) => {
    cleanupExpiredRecords();
    const user = (req as Request & { user: UserProfile }).user;
    const list = db.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ notifications: list });
  });

  app.post('/api/feedback', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    const { type, body, attachments } = req.body as {
      type: FeedbackType;
      body: string;
      attachments?: string[];
    };
    if (!body?.trim()) return sendError(res, 400, 'INVALID_INPUT', 'Nhập mô tả góp ý hoặc lỗi');
    if (attachments && attachments.length > 3) {
      return sendError(res, 400, 'ATTACHMENT_LIMIT', 'Tối đa 3 ảnh đính kèm');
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
    saveDb();
    res.json({ feedback: fb });
  });

  app.get('/api/admin/overview', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!user.isAdmin) return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Admin hệ thống được truy cập');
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
    res.json({ feedbacks, projects });
  });

  // R-2.5 Admin Role Reassignment
  app.post('/api/admin/reassign-roles', requireAuth, (req, res) => {
    const user = (req as Request & { user: UserProfile }).user;
    if (!user.isAdmin) return sendError(res, 403, 'NOT_AUTHORIZED', 'Chỉ Admin hệ thống được thực hiện');
    const { projectId, newOwnerId, newTreasurerId, reason } = req.body as {
      projectId: string;
      newOwnerId?: string;
      newTreasurerId?: string;
      reason: string;
    };
    const project = db.projects[projectId];
    if (!project) return sendError(res, 404, 'INVALID_INPUT', 'Không tìm thấy dự án');
    if (!reason?.trim()) return sendError(res, 400, 'INVALID_INPUT', 'Nhập lý do can thiệp quản trị');

    const activeMembers = db.members.filter((m) => m.projectId === projectId && m.status === 'active');
    if (newOwnerId) {
      const m = activeMembers.find((x) => x.userId === newOwnerId);
      if (!m) return sendError(res, 400, 'INVALID_INPUT', 'Chủ dự án mới phải là thành viên đang hoạt động');
      const old = activeMembers.find((x) => x.userId === project.ownerId);
      if (old && old.userId !== newOwnerId) old.role = 'admin';
      m.role = 'owner';
      project.ownerId = newOwnerId;
    }
    if (newTreasurerId) {
      const m = activeMembers.find((x) => x.userId === newTreasurerId);
      if (!m) return sendError(res, 400, 'INVALID_INPUT', 'Thủ quỹ mới phải là thành viên đang hoạt động');
      project.treasurerId = newTreasurerId;
      project.fundUnreconciled = true;
    }

    addLog(projectId, user, 'admin', 'Can thiệp phân quyền quản trị', reason.trim());
    for (const m of activeMembers) {
      addNotification(
        m.userId,
        'admin_intervention',
        `Can thiệp quản trị trong ${project.name}`,
        `Admin hệ thống đã cập nhật vai trò điều hành. Lý do: ${reason.trim()}`,
        project.id,
        'dash'
      );
    }
    saveDb();
    broadcastEvent({ projectId, scope: 'project', actorId: user.id });
    res.json({ ok: true });
  });

  // Vite or Static build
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

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SplitFun server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
