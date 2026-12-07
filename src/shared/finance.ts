import type {
  CategoryBreakdownItem,
  Expense,
  FundTransaction,
  MemberBalance,
  Project,
  ProjectMember,
  ProjectSummary,
  SettlementPayment,
  SettlementStatus,
  UserProfile,
} from './types';

function roundHalfAwayFromZero(val: number): number {
  if (Math.abs(val) < 1e-9) return 0;
  return Math.sign(val) * Math.round(Math.abs(val));
}

export function normalizeCompanionCounts(
  participantIds: string[],
  raw?: Record<string, unknown> | null
): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const allowed = new Set(participantIds);
  const out: Record<string, number> = {};
  for (const [uid, val] of Object.entries(raw)) {
    if (!allowed.has(uid)) continue;
    const n = typeof val === 'number' ? val : Number(val);
    if (Number.isFinite(n) && n >= 1) {
      out[uid] = Math.floor(n);
    }
  }
  return out;
}

export function computeExpenseParticipantShares(
  exp: Pick<Expense, 'amountMinor' | 'participantIds' | 'companionCounts'>
): {
  totalUnits: number;
  totalCompanions: number;
  unitShare: number;
  unitsByUserId: Record<string, number>;
  sharesByUserId: Record<string, number>;
} {
  const unitsByUserId: Record<string, number> = {};
  const sharesByUserId: Record<string, number> = {};
  let totalUnits = 0;
  let totalCompanions = 0;

  for (const pid of exp.participantIds) {
    const rawComp = exp.companionCounts?.[pid] ?? 0;
    const comp = Number.isFinite(rawComp) && rawComp > 0 ? Math.floor(rawComp) : 0;
    const units = 1 + comp;
    unitsByUserId[pid] = units;
    totalUnits += units;
    totalCompanions += comp;
  }

  const unitShare = totalUnits > 0 ? exp.amountMinor / totalUnits : 0;
  for (const pid of exp.participantIds) {
    sharesByUserId[pid] = unitShare * (unitsByUserId[pid] ?? 1);
  }

  return {
    totalUnits,
    totalCompanions,
    unitShare,
    unitsByUserId,
    sharesByUserId,
  };
}

export function computeProjectFinances(params: {
  project: Project;
  members: ProjectMember[];
  usersById: Record<string, UserProfile>;
  expenses: Expense[];
  fundTransactions: FundTransaction[];
  settlementPayments: SettlementPayment[];
}): {
  summary: ProjectSummary;
  balances: MemberBalance[];
  categoryBreakdown: CategoryBreakdownItem[];
} {
  const { project, members, usersById, expenses, fundTransactions, settlementPayments } = params;

  // Collect all user IDs that belong to project or appear in financial records (R-2.2)
  const memberMap = new Map<string, ProjectMember>();
  for (const m of members) {
    memberMap.set(m.userId, m);
  }

  const allUserIds = new Set<string>(members.map((m) => m.userId));
  for (const e of expenses) {
    allUserIds.add(e.payerId);
    for (const p of e.participantIds) allUserIds.add(p);
  }
  for (const ft of fundTransactions) {
    allUserIds.add(ft.memberId);
  }

  const paidMap = new Map<string, number>();
  const owedMap = new Map<string, number>();
  const fundMap = new Map<string, number>();

  for (const uid of allUserIds) {
    paidMap.set(uid, 0);
    owedMap.set(uid, 0);
    fundMap.set(uid, 0);
  }

  let totalExpenseMinor = 0;
  const catMap = new Map<string, number>();

  for (const exp of expenses) {
    totalExpenseMinor += exp.amountMinor;
    catMap.set(exp.category, (catMap.get(exp.category) ?? 0) + exp.amountMinor);
    paidMap.set(exp.payerId, (paidMap.get(exp.payerId) ?? 0) + exp.amountMinor);

    const { sharesByUserId } = computeExpenseParticipantShares(exp);
    for (const pid of exp.participantIds) {
      const share = sharesByUserId[pid] ?? 0;
      owedMap.set(pid, (owedMap.get(pid) ?? 0) + share);
    }
  }

  let totalAdvanceMinor = 0;
  let totalDepositMinor = 0;
  let totalRefundMinor = 0;

  for (const ft of fundTransactions) {
    if (ft.kind === 'advance') {
      totalAdvanceMinor += ft.amountMinor;
      fundMap.set(ft.memberId, (fundMap.get(ft.memberId) ?? 0) + ft.amountMinor);
    } else if (ft.kind === 'deposit') {
      totalDepositMinor += ft.amountMinor;
      fundMap.set(ft.memberId, (fundMap.get(ft.memberId) ?? 0) + ft.amountMinor);
    } else if (ft.kind === 'refund') {
      totalRefundMinor += ft.amountMinor;
      fundMap.set(ft.memberId, (fundMap.get(ft.memberId) ?? 0) - ft.amountMinor);
    }
  }

  const initialFundMinor = Math.max(0, Math.round(project.initialFundMinor ?? 0));
  const activeMemberIds = new Set(
    members.filter((m) => m.status === 'active').map((m) => m.userId)
  );
  const divisorCount = activeMemberIds.size > 0 ? activeMemberIds.size : allUserIds.size;
  const initialFundPerMemberRaw =
    initialFundMinor > 0 && divisorCount > 0 ? initialFundMinor / divisorCount : 0;

  const fundBalanceMinor =
    initialFundMinor + totalAdvanceMinor + totalDepositMinor - totalRefundMinor;

  const paymentByMember = new Map<string, SettlementPayment>();
  for (const sp of settlementPayments) {
    paymentByMember.set(sp.memberId, sp);
  }

  // First compute non-treasurer members with roundHalfAwayFromZero (R-2.4)
  const rawBalances: Array<{
    uid: string;
    paidRaw: number;
    owedRaw: number;
    expenseDiffRaw: number;
    fundContributionMinor: number;
    initialFundShareRaw: number;
    netRaw: number;
    isTreasurer: boolean;
  }> = [];

  for (const uid of allUserIds) {
    const paidRaw = paidMap.get(uid) ?? 0;
    const owedRaw = owedMap.get(uid) ?? 0;
    const expenseDiffRaw = paidRaw - owedRaw;
    const fundContributionMinor = fundMap.get(uid) ?? 0;
    const initialFundShareRaw =
      initialFundMinor > 0 && (activeMemberIds.size === 0 || activeMemberIds.has(uid))
        ? initialFundPerMemberRaw
        : 0;
    const netRaw = expenseDiffRaw + fundContributionMinor + initialFundShareRaw;
    rawBalances.push({
      uid,
      paidRaw,
      owedRaw,
      expenseDiffRaw,
      fundContributionMinor,
      initialFundShareRaw,
      netRaw,
      isTreasurer: uid === project.treasurerId,
    });
  }

  let nonTreasurerRoundedSum = 0;
  let nonTreasurerRawSum = 0;
  const roundedNetMap = new Map<string, number>();

  for (const rb of rawBalances) {
    if (!rb.isTreasurer) {
      const r = roundHalfAwayFromZero(rb.netRaw);
      roundedNetMap.set(rb.uid, r);
      nonTreasurerRoundedSum += r;
      nonTreasurerRawSum += rb.netRaw;
    }
  }

  // Treasurer absorbs rounding residual so sum(netFinal) === 0 (R-1.4 & R-2.4)
  // Note: If treasurer also had fundContribution (unusual), net_final of treasurer in R-1.4
  // equals -(sum of non-treasurer netFinal) = fundBalance + (-sum(nonTreasurer netRaw))
  // Wait: let's check R-1.4:
  // In R-1.4 Đà Lạt example:
  // Sanh net_final = +3,600,000, Lư = -1,800,000, Phượng = -1,040,000 => sum = +760,000
  // Fund balance = 4,000,000.
  // Treasurer Sơn: expenseDiff = +3,240,000.
  //Wait: check R-1.4 formula carefully!
  // Let's re-read R-1.4:
  // "Thủ quỹ giữ quỹ 4.000.000 + thu về (1.800.000 + 1.040.000) - hoàn 3.600.000 = 3.240.000"
  // Wait: 4,000,000 + 1,800,000 + 1,040,000 - 3,600,000 = 3,240,000!
  // Notice why: sum of non-treasurer net_final = +3,600,000 - 1,800,000 - 1,040,000 = +760,000.
  // Fund balance = 4,000,000.
  // Treasurer retains = fundBalance - sum(nonTreasurer net_final) = 4,000,000 - 760,000 = 3,240,000!
  // AND notice: sum(expenseDiff) across all 4 = 0.
  // Sum(fundContribution) of Sanh+Lư+Phượng = 4,000,000 (assuming Treasurer didn't put money into their own fund, or if they did, fundBalance includes it!).
  // Therefore: fundBalance - sum(nonTreasurer net_final) === (treasurer expenseDiff + treasurer fundContribution) + roundingResidual!
  // Let's verify:
  // Sum(all raw net) = Sum(expenseDiff) + Sum(fundContribution) = 0 + fundBalance = fundBalance.
  // So treasurer raw retention = fundBalance - sum(nonTreasurer raw net) = (treasurer paid - treasurer owed + treasurer fundContribution).
  // And rounded treasurer retention = fundBalance - sum(nonTreasurer rounded netFinal)!
  // Let's check:
  // Case A (no fund): fundBalance = 0. Treasurer netFinal = 0 - sum(nonTreasurer rounded netFinal). Sum of all netFinal = 0.
  // Case B (Đà Lạt with 4M fund): fundBalance = 4,000,000. Non-treasurer rounded sum = +760,000.
  // Treasurer netFinal = 4,000,000 - 760,000 = +3,240,000! Exact match with R-1.4!

  const treasurerRaw = rawBalances.find((b) => b.isTreasurer);
  const treasurerExpectedFromRaw = treasurerRaw ? roundHalfAwayFromZero(treasurerRaw.netRaw) : 0;
  const treasurerNetFinal = fundBalanceMinor - nonTreasurerRoundedSum;
  const roundingResidualMinor = treasurerNetFinal - treasurerExpectedFromRaw;

  if (treasurerRaw) {
    roundedNetMap.set(treasurerRaw.uid, treasurerNetFinal);
  }

  let settledNonTreasurerCount = 0;
  let totalNonTreasurerCount = 0;

  const balances: MemberBalance[] = [];

  for (const rb of rawBalances) {
    const member = memberMap.get(rb.uid);
    const user = usersById[rb.uid];
    const displayName = user?.deletedAt
      ? 'Thành viên đã xóa tài khoản'
      : user?.displayName ?? 'Thành viên';
    const isActive = member ? member.status === 'active' : false;
    const role = member?.role ?? 'member';
    const netFinalMinor = roundedNetMap.get(rb.uid) ?? 0;
    const sp = paymentByMember.get(rb.uid);
    const confirmedNetMinor = sp ? sp.confirmedNetMinor : null;
    const adjustDeltaMinor = sp ? netFinalMinor - sp.confirmedNetMinor : 0;

    let status: SettlementStatus = 'unpaid';
    if (!rb.isTreasurer) {
      totalNonTreasurerCount += 1;
      if (sp) {
        if (adjustDeltaMinor === 0) {
          status = 'settled';
          settledNonTreasurerCount += 1;
        } else {
          status = 'adjust';
        }
      } else if (netFinalMinor === 0) {
        status = 'settled';
        settledNonTreasurerCount += 1;
      } else {
        status = 'unpaid';
      }
    }

    balances.push({
      userId: rb.uid,
      displayName,
      avatarUrl: user?.deletedAt ? null : user?.avatarUrl ?? null,
      role,
      isActive,
      isTreasurer: rb.isTreasurer,
      paidRaw: rb.paidRaw,
      owedRaw: rb.owedRaw,
      expenseDiffRaw: rb.expenseDiffRaw,
      fundContributionMinor: rb.fundContributionMinor,
      initialFundShareRaw: rb.initialFundShareRaw,
      netRaw: rb.netRaw,
      netFinalMinor,
      confirmedNetMinor,
      adjustDeltaMinor,
      status,
      hasRoundingDiff: rb.isTreasurer && roundingResidualMinor !== 0,
      qrUpdatedAt: user?.qrUpdatedAt ?? null,
      hasQr: Boolean(user?.qrDataUrl),
    });
  }

  // Update treasurer status now that non-treasurer counts are known (R-1.3)
  for (const b of balances) {
    if (b.isTreasurer) {
      b.status =
        totalNonTreasurerCount > 0 && settledNonTreasurerCount === totalNonTreasurerCount
          ? 'settled'
          : 'waiting';
    }
  }

  // Sort: Treasurer first, then active members, then inactive
  balances.sort((a, b) => {
    if (a.isTreasurer !== b.isTreasurer) return a.isTreasurer ? -1 : 1;
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, 'vi');
  });

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(catMap.entries())
    .map(([category, amountMinor]) => ({
      category,
      amountMinor,
      percentage: totalExpenseMinor > 0 ? Math.round((amountMinor / totalExpenseMinor) * 100) : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  return {
    summary: {
      totalExpenseMinor,
      totalAdvanceMinor,
      totalDepositMinor,
      totalRefundMinor,
      initialFundMinor,
      initialFundPerMemberRaw,
      fundBalanceMinor,
      expenseCount: expenses.length,
      settledNonTreasurerCount,
      totalNonTreasurerCount,
      roundingResidualMinor,
    },
    balances,
    categoryBreakdown,
  };
}
