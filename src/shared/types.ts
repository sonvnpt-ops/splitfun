export type Currency = 'VND' | 'USD';
export type ProjectStatus = 'preparing' | 'active' | 'ended';
export type MemberRole = 'owner' | 'admin' | 'member';
export type MemberStatus = 'active' | 'left' | 'removed';
export type FundKind = 'advance' | 'deposit' | 'refund';
export type SettlementStatus = 'settled' | 'unpaid' | 'adjust' | 'waiting';
export type AuthProvider = 'email' | 'google' | 'facebook';
export type Locale = 'vi' | 'en';
export type ThemeMode = 'system' | 'light' | 'dark';
export type FeedbackType = 'suggestion' | 'bug' | 'other';

export type ErrorCode =
  | 'EXPENSE_OVER_LIMIT'
  | 'PAYER_NOT_IN_PARTICIPANTS'
  | 'NO_PARTICIPANTS'
  | 'PROJECT_ENDED'
  | 'EXPENSE_LOCKED'
  | 'ATTACHMENT_LIMIT'
  | 'FILE_TOO_LARGE'
  | 'FILE_TYPE_NOT_ALLOWED'
  | 'NOT_AUTHORIZED'
  | 'MEMBER_HAS_OBLIGATIONS'
  | 'TREASURER_HANDOVER_REQUIRED'
  | 'INVITE_REVOKED'
  | 'DUPLICATE_JOIN_REQUEST'
  | 'BACKUP_LIMIT_REACHED'
  | 'ACCOUNT_DELETE_BLOCKED'
  | 'CANNOT_CONFIRM_TREASURER'
  | 'HANDOVER_IN_PROGRESS'
  | 'ALREADY_PROCESSED'
  | 'RATE_LIMITED'
  | 'INVALID_TOKEN'
  | 'INVALID_INPUT'
  | 'ACCOUNT_LOCKED'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_OTP'
  | 'AUTH_PROVIDER_MISMATCH';

export interface UserProfile {
  id: string;
  displayName: string;
  email: string;
  provider: AuthProvider;
  passwordHash?: string;
  avatarUrl?: string;
  qrDataUrl?: string | null;
  qrUpdatedAt?: string | null;
  locale: Locale;
  theme: ThemeMode;
  isAdmin: boolean;
  failedAttempts: number;
  lockedUntil?: string | null;
  deletedAt?: string | null;
  createdAt: string;
}

export interface ProjectMember {
  projectId: string;
  userId: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: string;
  leftAt?: string | null;
}

export interface Project {
  id: string;
  name: string;
  status: ProjectStatus;
  currency: Currency;
  expenseLimitMinor: number | null;
  startDate: string | null;
  endDate: string | null;
  ownerId: string;
  treasurerId: string;
  inviteToken: string;
  inviteRevokedAt: string | null;
  categories: string[];
  deleteRequestedAt: string | null;
  statusBeforeDelete: ProjectStatus | null;
  fundUnreconciled: boolean;
  initialFundMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface JoinRequest {
  id: string;
  projectId: string;
  userId: string;
  status: 'pending' | 'approved' | 'rejected' | 'auto_rejected';
  reviewedBy?: string | null;
  createdAt: string;
}

export interface ExpenseAttachment {
  id: string;
  dataUrl: string;
  thumbUrl: string;
  sizeBytes: number;
  mime: string;
  name: string;
}

export interface Expense {
  id: string;
  projectId: string;
  spentOn: string;
  title: string;
  category: string;
  amountMinor: number;
  payerId: string;
  participantIds: string[];
  companionCounts?: Record<string, number>;
  attachments: ExpenseAttachment[];
  createdBy: string;
  lockedAt: string | null;
  clientRequestId: string;
  createdAt: string;
  updatedAt: string;
}

export interface FundTransaction {
  id: string;
  projectId: string;
  kind: FundKind;
  memberId: string;
  amountMinor: number;
  note: string;
  attachmentDataUrl?: string | null;
  clientRequestId: string;
  createdBy: string;
  createdAt: string;
}

export interface SettlementPayment {
  projectId: string;
  memberId: string;
  confirmedBy: string;
  confirmedAt: string;
  confirmedNetMinor: number;
}

export interface TreasurerHandover {
  id: string;
  projectId: string;
  fromUserId: string;
  toUserId: string;
  reconciledBalanceMinor: number;
  reconciledAt: string | null;
  fromConfirmedAt: string | null;
  toConfirmedAt: string | null;
  expiresAt: string;
  status: 'pending' | 'completed' | 'cancelled' | 'expired';
  createdAt: string;
}

export interface ProjectBackup {
  id: string;
  projectId: string;
  createdBy: string;
  createdAt: string;
  label: string;
  payload: {
    expenses: Expense[];
    fundTransactions: FundTransaction[];
    settlementPayments: SettlementPayment[];
  };
}

export interface ReportLink {
  id: string;
  projectId: string;
  token: string;
  createdBy: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  projectId?: string;
  kind:
    | 'expense_added'
    | 'join_request'
    | 'join_reviewed'
    | 'settlement_changed'
    | 'payment_confirmed'
    | 'payment_reminder'
    | 'qr_updated'
    | 'handover'
    | 'admin_intervention';
  title: string;
  body: string;
  targetScreen?: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  projectId: string;
  actorId: string;
  actorName: string;
  kind: 'expense' | 'fund' | 'member' | 'role' | 'settlement' | 'settings' | 'handover' | 'admin';
  action: string;
  objectLabel: string;
  createdAt: string;
}

export interface FeedbackItem {
  id: string;
  code: string;
  userId: string;
  userEmail: string;
  type: FeedbackType;
  body: string;
  attachments: string[];
  createdAt: string;
}

export interface MemberBalance {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  role: MemberRole;
  isActive: boolean;
  isTreasurer: boolean;
  paidRaw: number;
  owedRaw: number;
  expenseDiffRaw: number;
  fundContributionMinor: number;
  initialFundShareRaw: number;
  netRaw: number;
  netFinalMinor: number;
  confirmedNetMinor: number | null;
  adjustDeltaMinor: number;
  status: SettlementStatus;
  hasRoundingDiff: boolean;
  qrUpdatedAt: string | null;
  hasQr: boolean;
}

export interface ProjectSummary {
  totalExpenseMinor: number;
  totalAdvanceMinor: number;
  totalDepositMinor: number;
  totalRefundMinor: number;
  initialFundMinor: number;
  initialFundPerMemberRaw: number;
  fundBalanceMinor: number;
  expenseCount: number;
  settledNonTreasurerCount: number;
  totalNonTreasurerCount: number;
  roundingResidualMinor: number;
}

export interface CategoryBreakdownItem {
  category: string;
  amountMinor: number;
  percentage: number;
}

export interface ProjectCardDTO {
  project: Project;
  memberCount: number;
  totalExpenseMinor: number;
  myRole: MemberRole | null;
  isTreasurer: boolean;
}

export interface ProjectDetailDTO {
  project: Project;
  members: Array<
    ProjectMember & {
      displayName: string;
      email: string;
      avatarUrl?: string | null;
      hasQr: boolean;
      qrUpdatedAt: string | null;
      deletedAt: string | null;
    }
  >;
  joinRequests: Array<JoinRequest & { displayName: string; email: string; avatarUrl?: string | null }>;
  expenses: Expense[];
  fundTransactions: FundTransaction[];
  settlementPayments: SettlementPayment[];
  handover: TreasurerHandover | null;
  backups: ProjectBackup[];
  reportLinks: ReportLink[];
  activityLogs: ActivityLog[];
  summary: ProjectSummary;
  balances: MemberBalance[];
  categoryBreakdown: CategoryBreakdownItem[];
  myRole: MemberRole | null;
  myStatus: MemberStatus | null;
  isTreasurer: boolean;
  canViewFullFinance: boolean;
}
