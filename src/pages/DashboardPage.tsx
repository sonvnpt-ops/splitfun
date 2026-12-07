import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Scale,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { CategoryBreakdownChart, PaidVsOwedBars } from '../components/Charts';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import { formatDate, formatMoney } from '../lib/format';
import { computeExpenseParticipantShares } from '../shared/finance';
import type { Locale, ProjectDetailDTO, ProjectStatus } from '../shared/types';

interface DashboardPageProps {
  detail: ProjectDetailDTO;
  currentUserId: string;
  locale: Locale;
  isOffline: boolean;
  onNavigate: (screen: string) => void;
  onOpenExpense: (expId: string) => void;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  detail,
  currentUserId,
  locale,
  isOffline,
  onNavigate,
  onOpenExpense,
  onRefresh,
  onToast,
}) => {
  const isEn = locale === 'en';
  const { project, summary, balances, categoryBreakdown, expenses, canViewFullFinance } = detail;
  const activeMembersCount = detail.members.filter((m) => m.status === 'active').length;
  const treasurer = detail.members.find((m) => m.userId === project.treasurerId);
  const myBalance = balances.find((b) => b.userId === currentUserId);
  const isAdminOnly = detail.myRole === 'admin' && !detail.isTreasurer;
  const isOwner = detail.myRole === 'owner';
  const isLeftOrRemoved = detail.myStatus !== 'active';
  const [endModalOpen, setEndModalOpen] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const progressPct =
    summary.totalNonTreasurerCount > 0
      ? Math.round((summary.settledNonTreasurerCount / summary.totalNonTreasurerCount) * 100)
      : 100;

  const recentExpenses = expenses.slice(0, 5);

  const handleConfirmReconcile = async () => {
    try {
      await api.confirmFundReconcile(project.id);
      onToast(isEn ? 'Fund balance reconciled' : 'Đã xác nhận đối chiếu số dư quỹ');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi xác nhận');
    }
  };

  const applyStatusChange = async (nextStatus: ProjectStatus) => {
    if (nextStatus === project.status || statusUpdating) return;
    setStatusUpdating(true);
    try {
      await api.changeProjectStatus(project.id, nextStatus);
      setEndModalOpen(false);
      onToast(
        nextStatus === 'ended'
          ? isEn
            ? 'Project ended; expenses locked'
            : 'Đã kết thúc dự án và khóa khoản chi'
          : isEn
          ? 'Project status updated'
          : 'Đã cập nhật trạng thái dự án'
      );
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi đổi trạng thái');
    } finally {
      setStatusUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">{project.name}</h1>
          <p className="text-sm text-[var(--sf-muted)] mt-0.5">
            {activeMembersCount} {isEn ? 'active members' : 'thành viên'} ·{' '}
            {isEn ? 'Treasurer' : 'Thủ quỹ'}: {treasurer?.displayName ?? '—'} ·{' '}
            <span
              className={
                project.status === 'ended'
                  ? 'text-[var(--sf-neg)] font-semibold'
                  : 'text-[var(--sf-pos)] font-semibold'
              }
            >
              {project.status === 'preparing'
                ? isEn
                  ? 'Preparing'
                  : 'Chuẩn bị'
                : project.status === 'active'
                ? isEn
                  ? 'Active'
                  : 'Đang hoạt động'
                : isEn
                ? 'Ended'
                : 'Đã kết thúc'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isOwner && (
            <div
              role="group"
              aria-label={isEn ? 'Project status' : 'Trạng thái dự án'}
              className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1"
            >
              {(
                [
                  ['preparing', isEn ? 'Preparing' : 'Chuẩn bị'],
                  ['active', isEn ? 'Active' : 'Đang hoạt động'],
                  ['ended', isEn ? 'Ended' : 'Đã kết thúc'],
                ] as const
              ).map(([st, label]) => {
                const active = project.status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    disabled={isOffline || statusUpdating}
                    aria-pressed={active}
                    onClick={() => {
                      if (st === project.status) return;
                      if (st === 'ended') {
                        setEndModalOpen(true);
                      } else {
                        applyStatusChange(st);
                      }
                    }}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                      active
                        ? st === 'ended'
                          ? 'bg-[var(--sf-neg)] text-white'
                          : 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                        : 'text-[var(--sf-muted)] hover:text-[var(--sf-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {!isLeftOrRemoved && project.status !== 'ended' && (
            <button
              type="button"
              disabled={isOffline}
              onClick={() => onNavigate('add')}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {isEn ? 'Add Expense' : 'Thêm khoản chi'}
            </button>
          )}
        </div>
      </div>

      {/* R-2.5 Fund unreconciled warning after Admin role reassignment */}
      {project.fundUnreconciled && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-[var(--sf-warn-soft)] p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-[var(--sf-warn)]">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {isEn
                  ? 'Fund requires reconciliation after administrative role reassignment'
                  : 'Quỹ cần đối chiếu lại sau can thiệp phân quyền quản trị'}
              </p>
              <p className="text-xs opacity-90">
                {isEn
                  ? 'The new Treasurer must verify physical cash/bank balance and confirm receipt.'
                  : 'Thủ quỹ mới cần kiểm tra tiền thực tế và xác nhận tiếp nhận quỹ.'}
              </p>
            </div>
          </div>
          {detail.isTreasurer && !isOffline && (
            <button
              type="button"
              onClick={handleConfirmReconcile}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-ink)] text-[var(--sf-bg)] text-sm font-semibold whitespace-nowrap shrink-0"
            >
              {isEn ? 'Confirm Fund Receipt' : 'Xác nhận tiếp nhận quỹ'}
            </button>
          )}
        </div>
      )}

      {/* R-1.5 Handover pending notice */}
      {detail.handover && (
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-primary-soft)] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[var(--sf-primary)]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>
              {isEn
                ? 'Treasurer handover is in progress. Fund transactions are temporarily locked.'
                : 'Đang trong quá trình bàn giao Thủ quỹ. Quỹ tạm thời bị khóa.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('hand')}
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            {isEn ? 'View Handover' : 'Xem bàn giao'}
          </button>
        </div>
      )}

      {/* Admin without financial permissions view (PRD 4.2) */}
      {isAdminOnly ? (
        <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-[var(--sf-ink)]">
            <Users className="w-5 h-5 text-[var(--sf-primary)]" />
            <h2 className="text-lg font-semibold">
              {isEn ? 'Project Admin Workspace' : 'Khu vực Quản trị viên'}
            </h2>
          </div>
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn
              ? 'As Project Admin (not Treasurer), you manage member join requests while project financial details remain restricted to the Owner and Treasurer.'
              : 'Với vai trò Quản trị viên (không kiêm Thủ quỹ), bạn hỗ trợ duyệt yêu cầu tham gia dự án. Chi tiết tài chính toàn dự án chỉ hiển thị với Chủ dự án và Thủ quỹ.'}
          </p>
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('mem')}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
            >
              {isEn
                ? `Manage Members (${detail.joinRequests.length} pending)`
                : `Quản lý thành viên (${detail.joinRequests.length} chờ duyệt)`}
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Hero Financial Summary */}
          <section
            aria-label={isEn ? 'Financial overview' : 'Tổng quan tài chính'}
            className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 sm:p-6 space-y-5"
          >
            {canViewFullFinance ? (
              <>
                <div>
                  <div className="text-sm text-[var(--sf-muted)]">
                    {isEn ? 'Total project expenses' : 'Tổng chi phí dự án'}
                  </div>
                  <div className="num text-3xl sm:text-4xl font-bold text-[var(--sf-ink)] mt-1">
                    {formatMoney(summary.totalExpenseMinor, project.currency, locale)}
                  </div>
                </div>

                <div className="border-t border-dashed border-[var(--sf-border)] pt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <div className="text-xs text-[var(--sf-muted)]">
                      {isEn ? 'Initial fund' : 'Quỹ gốc'}
                    </div>
                    <div className="num text-lg font-semibold text-[var(--sf-ink)] mt-0.5">
                      {formatMoney(summary.initialFundMinor, project.currency, locale)}
                    </div>
                    {summary.initialFundMinor > 0 && (
                      <div className="text-[11px] text-[var(--sf-pos)] mt-0.5">
                        {isEn ? '−' : 'Giảm '}
                        <span className="num">
                          {formatMoney(summary.initialFundPerMemberRaw, project.currency, locale)}
                        </span>
                        {isEn ? '/member' : '/người'}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs text-[var(--sf-muted)]">
                      {isEn ? 'Total advances' : 'Tổng tạm ứng'}
                    </div>
                    <div className="num text-lg font-semibold text-[var(--sf-ink)] mt-0.5">
                      {formatMoney(summary.totalAdvanceMinor, project.currency, locale)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[var(--sf-muted)]">
                      {isEn ? 'Current fund balance' : 'Số dư quỹ hiện tại'}
                    </div>
                    <div className="num text-lg font-semibold text-[var(--sf-ink)] mt-0.5">
                      {formatMoney(summary.fundBalanceMinor, project.currency, locale)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[var(--sf-muted)]">
                      {isEn ? 'Expense entries' : 'Số khoản chi'}
                    </div>
                    <div className="num text-lg font-semibold text-[var(--sf-ink)] mt-0.5">
                      {summary.expenseCount}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div
                  className={`grid grid-cols-1 ${
                    summary.initialFundMinor > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
                  } gap-4`}
                >
                  <div>
                    <div className="text-sm text-[var(--sf-muted)]">
                      {isEn ? 'You paid' : 'Bạn đã thanh toán'}
                    </div>
                    <div className="num text-2xl sm:text-3xl font-bold text-[var(--sf-ink)] mt-1">
                      {formatMoney(myBalance?.paidRaw ?? 0, project.currency, locale)}
                    </div>
                  </div>
                  <div>
                    <div className="text-sm text-[var(--sf-muted)]">
                      {isEn ? 'Your share owed' : 'Bạn phải chịu'}
                    </div>
                    <div className="num text-2xl sm:text-3xl font-bold text-[var(--sf-ink)] mt-1">
                      {formatMoney(myBalance?.owedRaw ?? 0, project.currency, locale)}
                    </div>
                  </div>
                  <div>
                    <div className="text-sm text-[var(--sf-muted)]">
                      {isEn ? 'Fund contribution' : 'Đã nộp quỹ / tạm ứng'}
                    </div>
                    <div className="num text-2xl sm:text-3xl font-bold text-[var(--sf-ink)] mt-1">
                      {formatMoney(myBalance?.fundContributionMinor ?? 0, project.currency, locale)}
                    </div>
                  </div>
                  {summary.initialFundMinor > 0 && (
                    <div>
                      <div className="text-sm text-[var(--sf-muted)]">
                        {isEn ? 'Initial fund credit' : 'Giảm từ quỹ gốc'}
                      </div>
                      <div className="num text-2xl sm:text-3xl font-bold text-[var(--sf-pos)] mt-1">
                        +{formatMoney(myBalance?.initialFundShareRaw ?? 0, project.currency, locale)}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Settlement Progress (counts non-treasurer members per R-1.3) */}
            <div className="border-t border-dashed border-[var(--sf-border)] pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-[var(--sf-muted)]">
                  {isEn
                    ? 'Settlement progress (excluding Treasurer)'
                    : 'Tiến độ quyết toán thành viên'}
                </span>
                <span className="num font-semibold text-[var(--sf-ink)]">
                  {summary.settledNonTreasurerCount}/{summary.totalNonTreasurerCount}{' '}
                  {isEn ? 'settled' : 'đã xong'}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2.5 rounded-full bg-[var(--sf-surface-subtle)] overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-[var(--sf-pos)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {myBalance && (
                  <div className="text-sm text-[var(--sf-muted)] inline-flex items-center gap-1.5">
                    {myBalance.status === 'settled' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[var(--sf-pos)]" />
                        <span className="text-[var(--sf-pos)] font-semibold">
                          {isEn ? 'Your settlement is complete' : 'Phần của bạn đã quyết toán xong'}
                        </span>
                      </>
                    ) : (
                      <span>
                        {myBalance.isTreasurer
                          ? myBalance.netFinalMinor >= 0
                            ? `${isEn ? 'Retain in fund' : 'Thủ quỹ giữ lại'}: `
                            : `${isEn ? 'Treasurer covers' : 'Thủ quỹ cần bù'}: `
                          : myBalance.netFinalMinor >= 0
                          ? `${isEn ? 'You receive' : 'Bạn được nhận'}: `
                          : `${isEn ? 'You transfer' : 'Bạn cần chuyển'}: `}
                        <strong className="num text-[var(--sf-ink)]">
                          {formatMoney(Math.abs(myBalance.netFinalMinor), project.currency, locale)}
                        </strong>
                      </span>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('settle')}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Scale className="w-4 h-4" />
                  {isEn ? 'View Settlement' : 'Xem quyết toán'}
                </button>
              </div>
            </div>
          </section>

          {/* Charts for Owner / Treasurer */}
          {canViewFullFinance && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--sf-ink)]">
                    {isEn ? 'Paid vs. Owed by Member' : 'Đã chi và phải chịu'}
                  </h2>
                  <p className="text-xs text-[var(--sf-muted)]">
                    {isEn
                      ? 'Solid bar: paid · Translucent bar: owed'
                      : 'Thanh đậm: đã chi · Thanh nhạt: phải chịu'}
                  </p>
                </div>
                <PaidVsOwedBars
                  balances={balances}
                  currency={project.currency}
                  locale={locale}
                />
              </section>

              <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--sf-ink)]">
                    {isEn ? 'By Category' : 'Chi phí theo danh mục'}
                  </h2>
                  <p className="text-xs text-[var(--sf-muted)]">
                    {isEn ? 'Distribution across project categories' : 'Tỷ trọng theo từng danh mục'}
                  </p>
                </div>
                <CategoryBreakdownChart
                  items={categoryBreakdown}
                  currency={project.currency}
                  locale={locale}
                />
              </section>
            </div>
          )}

          {/* Recent Expenses */}
          <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--sf-ink)]">
                {isEn ? 'Recent Expenses' : 'Khoản chi gần đây'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('exp')}
                className="min-h-[38px] px-3 rounded-lg text-sm font-semibold text-[var(--sf-primary)] hover:bg-[var(--sf-primary-soft)] whitespace-nowrap shrink-0"
              >
                {isEn ? 'View all' : 'Xem tất cả'}
              </button>
            </div>

            {recentExpenses.length === 0 ? (
              <p className="text-sm text-[var(--sf-muted)] py-4">
                {isEn ? 'No expenses recorded yet.' : 'Chưa có khoản chi nào.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--sf-border)]">
                {recentExpenses.map((exp) => {
                  const payer =
                    detail.members.find((m) => m.userId === exp.payerId)?.displayName ?? '—';
                  const { totalCompanions } = computeExpenseParticipantShares(exp);
                  return (
                    <button
                      key={exp.id}
                      type="button"
                      onClick={() => onOpenExpense(exp.id)}
                      className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--sf-surface-subtle)] -mx-2 px-2 rounded-xl transition-colors min-h-[56px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[var(--sf-ink)] truncate">
                          {exp.title}
                        </div>
                        <div className="text-xs text-[var(--sf-muted)] truncate">
                          {exp.category} · {payer} {isEn ? 'paid' : 'trả'} ·{' '}
                          {totalCompanions > 0
                            ? isEn
                              ? `${exp.participantIds.length} + ${totalCompanions} comp.`
                              : `${exp.participantIds.length} + ${totalCompanions} đi kèm`
                            : `${exp.participantIds.length} ${isEn ? 'split' : 'người chịu'}`}{' '}
                          · {formatDate(exp.spentOn, locale)}
                        </div>
                      </div>
                      <span className="num text-sm font-semibold text-[var(--sf-ink)] shrink-0">
                        {formatMoney(exp.amountMinor, project.currency, locale)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {endModalOpen && (
        <Modal
          title={isEn ? 'End Project?' : 'Kết thúc dự án?'}
          onClose={() => setEndModalOpen(false)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn
                ? `All ${expenses.length} expenses and fund transactions will be locked. You can still confirm settlements or reopen the project later.`
                : `Toàn bộ ${expenses.length} khoản chi và giao dịch quỹ sẽ bị khóa. Bạn vẫn có thể xác nhận quyết toán hoặc mở lại dự án sau này.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEndModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={statusUpdating}
                onClick={() => applyStatusChange('ended')}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-neg)] text-white text-sm font-semibold disabled:opacity-50"
              >
                {isEn ? 'Confirm End' : 'Kết thúc dự án'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
