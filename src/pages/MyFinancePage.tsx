import React, { useMemo } from 'react';
import { formatDate, formatMoney, formatSignedMoney } from '../lib/format';
import { computeExpenseParticipantShares } from '../shared/finance';
import type { Locale, ProjectDetailDTO } from '../shared/types';

interface MyFinancePageProps {
  detail: ProjectDetailDTO;
  currentUserId: string;
  locale: Locale;
}

export const MyFinancePage: React.FC<MyFinancePageProps> = ({
  detail,
  currentUserId,
  locale,
}) => {
  const isEn = locale === 'en';
  const { project, expenses, balances } = detail;
  const myBal = balances.find((b) => b.userId === currentUserId);
  const myName =
    detail.members.find((m) => m.userId === currentUserId)?.displayName ?? 'Bạn';

  const myParticipantExpenses = useMemo(
    () => expenses.filter((e) => e.participantIds.includes(currentUserId)),
    [expenses, currentUserId]
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of myParticipantExpenses) {
      const share = computeExpenseParticipantShares(e).sharesByUserId[currentUserId] ?? 0;
      map.set(e.category, (map.get(e.category) ?? 0) + share);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [myParticipantExpenses, currentUserId]);

  const byDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of myParticipantExpenses) {
      const share = computeExpenseParticipantShares(e).sharesByUserId[currentUserId] ?? 0;
      map.set(e.spentOn, (map.get(e.spentOn) ?? 0) + share);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [myParticipantExpenses, currentUserId]);

  if (detail.myRole === 'admin' && !detail.isTreasurer) {
    return (
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'My Finance' : 'Tài chính của tôi'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)] mt-2">
          {isEn
            ? 'Admins without financial permissions do not participate in project expense tracking.'
            : 'Quản trị viên không kiêm Thủ quỹ không xem chi tiết tài chính trong màn hình này.'}
        </p>
      </div>
    );
  }

  const paid = myBal?.paidRaw ?? 0;
  const owed = myBal?.owedRaw ?? 0;
  const fund = myBal?.fundContributionMinor ?? 0;
  const initialFundShare = myBal?.initialFundShareRaw ?? 0;
  const hasInitialFund = detail.summary.initialFundMinor > 0;
  const net = myBal?.netFinalMinor ?? 0;
  const maxCompare = Math.max(paid, owed, 1);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'My Finance' : 'Tài chính của tôi'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {myName} · {project.name}
        </p>
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          hasInitialFund ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
        } gap-3`}
      >
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
          <div className="text-xs text-[var(--sf-muted)]">
            {isEn ? 'Paid out of pocket' : 'Đã thanh toán'}
          </div>
          <div className="num text-xl font-bold text-[var(--sf-ink)] mt-1">
            {formatMoney(paid, project.currency, locale)}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
          <div className="text-xs text-[var(--sf-muted)]">
            {isEn ? 'Total share owed' : 'Phải chịu'}
          </div>
          <div className="num text-xl font-bold text-[var(--sf-ink)] mt-1">
            {formatMoney(owed, project.currency, locale)}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
          <div className="text-xs text-[var(--sf-muted)]">
            {isEn ? 'Fund contribution' : 'Đã nộp quỹ / tạm ứng'}
          </div>
          <div className="num text-xl font-bold text-[var(--sf-ink)] mt-1">
            {formatMoney(fund, project.currency, locale)}
          </div>
        </div>
        {hasInitialFund && (
          <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
            <div className="text-xs text-[var(--sf-muted)]">
              {isEn ? 'Initial fund credit' : 'Giảm từ quỹ gốc'}
            </div>
            <div className="num text-xl font-bold text-[var(--sf-pos)] mt-1">
              +{formatMoney(initialFundShare, project.currency, locale)}
            </div>
          </div>
        )}
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
          <div className="text-xs text-[var(--sf-muted)]">
            {isEn ? 'Net settlement' : 'Kết quả quyết toán'}
          </div>
          <div
            className={`num text-xl font-bold mt-1 ${
              net >= 0 ? 'text-[var(--sf-pos)]' : 'text-[var(--sf-neg)]'
            }`}
          >
            {formatSignedMoney(net, project.currency, locale)}
          </div>
        </div>
      </div>

      {/* Paid vs Owed Comparison */}
      <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-3">
        <h2 className="text-base font-bold text-[var(--sf-ink)]">
          {isEn ? 'Paid vs. Share Owed' : 'So sánh đã chi và phải chịu'}
        </h2>
        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-sm mb-1">
              <span className="text-[var(--sf-muted)]">{isEn ? 'Paid' : 'Đã trả'}</span>
              <span className="num font-semibold">{formatMoney(paid, project.currency, locale)}</span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--sf-surface-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--sf-primary)]"
                style={{ width: `${(paid / maxCompare) * 100}%` }}
              />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-sm mb-1">
              <span className="text-[var(--sf-muted)]">{isEn ? 'Owed' : 'Phải chịu'}</span>
              <span className="num font-semibold">{formatMoney(owed, project.currency, locale)}</span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--sf-surface-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--sf-primary)] opacity-40"
                style={{ width: `${(owed / maxCompare) * 100}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--sf-ink)]">
            {isEn ? 'My Share by Category' : 'Phần chịu chi theo danh mục'}
          </h2>
          {byCategory.length === 0 ? (
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn ? 'No expenses yet.' : 'Chưa có dữ liệu.'}
            </p>
          ) : (
            <div className="divide-y divide-[var(--sf-border)]">
              {byCategory.map(([cat, amt]) => (
                <div key={cat} className="py-2.5 flex justify-between text-sm">
                  <span className="text-[var(--sf-ink)]">{cat}</span>
                  <span className="num font-semibold text-[var(--sf-ink)]">
                    {formatMoney(amt, project.currency, locale)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--sf-ink)]">
            {isEn ? 'My Share Over Time' : 'Phần chịu chi theo thời gian'}
          </h2>
          {byDate.length === 0 ? (
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn ? 'No expenses yet.' : 'Chưa có dữ liệu.'}
            </p>
          ) : (
            <div className="space-y-3">
              {byDate.map(([dt, amt]) => (
                <div key={dt}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-[var(--sf-muted)]">{formatDate(dt, locale)}</span>
                    <span className="num font-semibold text-[var(--sf-ink)]">
                      {formatMoney(amt, project.currency, locale)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--sf-surface-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--sf-primary)]"
                      style={{ width: `${owed > 0 ? Math.min(100, (amt / owed) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
