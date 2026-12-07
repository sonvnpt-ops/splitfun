import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Pencil, Plus, Search, Wallet } from 'lucide-react';
import { FundSparkline } from '../components/Charts';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import { formatDateTime, formatMoney, formatSignedMoney } from '../lib/format';
import type { FundKind, Locale, ProjectDetailDTO } from '../shared/types';

interface FundPageProps {
  detail: ProjectDetailDTO;
  locale: Locale;
  isOffline: boolean;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export const FundPage: React.FC<FundPageProps> = ({
  detail,
  locale,
  isOffline,
  onRefresh,
  onToast,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | FundKind>('all');
  const [memberFilter, setMemberFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [showModal, setShowModal] = useState(false);

  const [kind, setKind] = useState<FundKind>('advance');
  const [memberId, setMemberId] = useState(() => {
    const active = detail.members.find((m) => m.status === 'active' && m.userId !== detail.project.treasurerId);
    return active?.userId ?? detail.members[0]?.userId ?? '';
  });
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [showInitialFundModal, setShowInitialFundModal] = useState(false);
  const [initialFundText, setInitialFundText] = useState('');
  const [initialFundErr, setInitialFundErr] = useState('');
  const [savingInitialFund, setSavingInitialFund] = useState(false);
  const reqIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  );

  const isEn = locale === 'en';
  const { project, fundTransactions, members, summary } = detail;
  const isUsd = project.currency === 'USD';
  const isTreasurer = detail.isTreasurer;
  const isAdminOnly = detail.myRole === 'admin' && !isTreasurer;
  const handoverPending = Boolean(detail.handover);
  const canRecord = isTreasurer && project.status !== 'ended' && !handoverPending && !isOffline;
  const activeMembersCount = members.filter((m) => m.status === 'active').length;

  const getMemberName = (uid: string) =>
    members.find((m) => m.userId === uid)?.displayName ?? 'Thành viên';

  const sparkPoints = useMemo(() => {
    const asc = [...fundTransactions].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const base = summary.initialFundMinor;
    let running = base;
    const pts = asc.map((t) => {
      running += t.kind === 'refund' ? -t.amountMinor : t.amountMinor;
      return running;
    });
    return base > 0 ? [base, ...pts] : pts;
  }, [fundTransactions, summary.initialFundMinor]);

  const filtered = useMemo(() => {
    return fundTransactions.filter((t) => {
      const matchKind = kindFilter === 'all' || t.kind === kindFilter;
      const matchMem = memberFilter === 'all' || t.memberId === memberFilter;
      const matchQ =
        t.note.toLowerCase().includes(query.toLowerCase()) ||
        getMemberName(t.memberId).toLowerCase().includes(query.toLowerCase());
      return matchKind && matchMem && matchQ;
    });
  }, [fundTransactions, kindFilter, memberFilter, query]);

  const kindLabel = (k: FundKind) => {
    if (k === 'advance') return isEn ? 'Advance' : 'Tạm ứng';
    if (k === 'deposit') return isEn ? 'Deposit' : 'Nộp tiền';
    return isEn ? 'Refund' : 'Hoàn tiền';
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    const amountMinor = isUsd
      ? Math.round(Number(amountText.replace(/[^\d.]/g, '')) * 100)
      : Number(amountText.replace(/\D/g, ''));

    if (!amountMinor || amountMinor <= 0) {
      setFormErr(isEn ? 'Enter amount greater than 0' : 'Vui lòng nhập số tiền lớn hơn 0');
      return;
    }
    if (!note.trim()) {
      setFormErr(
        isEn
          ? 'A note is required for every fund transaction'
          : 'Ghi chú là bắt buộc cho mọi giao dịch quỹ'
      );
      return;
    }

    setSaving(true);
    try {
      await api.recordFund(project.id, {
        kind,
        memberId,
        amountMinor,
        note: note.trim(),
        clientRequestId: reqIdRef.current,
      });
      reqIdRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : String(Date.now());
      setShowModal(false);
      setAmountText('');
      setNote('');
      onToast(isEn ? 'Fund transaction recorded' : 'Đã ghi nhận giao dịch quỹ');
      onRefresh();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Không thể ghi nhận');
    } finally {
      setSaving(false);
    }
  };

  const openInitialFundModal = () => {
    setInitialFundErr('');
    if (summary.initialFundMinor > 0) {
      setInitialFundText(
        isUsd ? (summary.initialFundMinor / 100).toString() : String(summary.initialFundMinor)
      );
    } else {
      setInitialFundText('');
    }
    setShowInitialFundModal(true);
  };

  const handleSaveInitialFund = async (e: React.FormEvent) => {
    e.preventDefault();
    setInitialFundErr('');
    const trimmed = initialFundText.trim();
    const amountMinor = !trimmed
      ? 0
      : isUsd
      ? Math.round(Number(trimmed.replace(/[^\d.]/g, '')) * 100)
      : Number(trimmed.replace(/\D/g, ''));

    if (!Number.isFinite(amountMinor) || amountMinor < 0) {
      setInitialFundErr(isEn ? 'Enter a valid non-negative amount' : 'Vui lòng nhập số tiền hợp lệ (>= 0)');
      return;
    }

    setSavingInitialFund(true);
    try {
      await api.updateInitialFund(project.id, amountMinor);
      setShowInitialFundModal(false);
      onToast(isEn ? 'Initial fund updated' : 'Đã cập nhật Quỹ gốc');
      onRefresh();
    } catch (err) {
      setInitialFundErr(err instanceof Error ? err.message : 'Không thể cập nhật Quỹ gốc');
    } finally {
      setSavingInitialFund(false);
    }
  };

  if (isAdminOnly) {
    return (
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center space-y-2">
        <h1 className="text-xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Shared Fund & Advances' : 'Quỹ chung và tạm ứng'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Project Admins without the Treasurer role do not view fund ledger details.'
            : 'Quản trị viên không kiêm Thủ quỹ không xem chi tiết sổ quỹ dự án.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {isEn ? 'Shared Fund & Advances' : 'Quỹ chung và tạm ứng'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn
              ? 'Advances are tracked separately from expenses and auto-offset in settlement.'
              : 'Tạm ứng được theo dõi riêng, không phải chi phí, và tự động cấn trừ khi quyết toán.'}
          </p>
        </div>

        {isTreasurer && (
          <button
            type="button"
            disabled={!canRecord}
            onClick={() => setShowModal(true)}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {isEn ? 'Record Transaction' : 'Ghi nhận giao dịch'}
          </button>
        )}
      </div>

      {/* R-1.5 Handover Pending Lock Banner */}
      {handoverPending && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-[var(--sf-warn-soft)] p-4 text-sm text-[var(--sf-warn)] flex items-center gap-2.5"
        >
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>
            {isEn
              ? 'Fund is temporarily locked while Treasurer handover is pending.'
              : 'Quỹ đang tạm khóa vì đang trong quá trình bàn giao Thủ quỹ.'}
          </span>
        </div>
      )}

      {/* Quỹ gốc (Initial Fund) Card */}
      {(detail.canViewFullFinance || summary.initialFundMinor > 0 || isTreasurer) && (
        <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-sm font-semibold text-[var(--sf-muted)]">
              {isEn ? 'Initial Fund (Quỹ gốc)' : 'Quỹ gốc ban đầu'}
            </div>
            <div className="num text-2xl font-bold text-[var(--sf-ink)]">
              {formatMoney(summary.initialFundMinor, project.currency, locale)}
            </div>
            <div className="text-xs text-[var(--sf-muted)]">
              {summary.initialFundMinor > 0 ? (
                isEn ? (
                  <>
                    Reduces each member&apos;s settlement by{' '}
                    <strong className="num text-[var(--sf-pos)]">
                      {formatMoney(summary.initialFundPerMemberRaw, project.currency, locale)}
                    </strong>{' '}
                    ({activeMembersCount} active members)
                  </>
                ) : (
                  <>
                    Mỗi thành viên được giảm quyết toán{' '}
                    <strong className="num text-[var(--sf-pos)]">
                      {formatMoney(summary.initialFundPerMemberRaw, project.currency, locale)}
                    </strong>{' '}
                    ({formatMoney(summary.initialFundMinor, project.currency, locale)} / {activeMembersCount} thành viên)
                  </>
                )
              ) : isTreasurer ? (
                isEn
                  ? 'Treasurer can set the starting project fund; split equally across members at settlement.'
                  : 'Thủ quỹ nhập số tiền quỹ có từ đầu; tiền quyết toán mỗi thành viên được giảm = Quỹ gốc / số thành viên.'
              ) : isEn ? (
                'No initial fund set for this project.'
              ) : (
                'Dự án chưa có quỹ gốc ban đầu.'
              )}
            </div>
          </div>

          {isTreasurer && (
            <button
              type="button"
              disabled={!canRecord}
              onClick={openInitialFundModal}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] text-sm font-semibold text-[var(--sf-ink)] hover:border-[var(--sf-primary)] disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Pencil className="w-4 h-4" />
              {summary.initialFundMinor > 0
                ? isEn
                  ? 'Edit Initial Fund'
                  : 'Sửa quỹ gốc'
                : isEn
                ? 'Set Initial Fund'
                : 'Nhập quỹ gốc'}
            </button>
          )}
        </section>
      )}

      {/* Fund Balance Card for Owner / Treasurer */}
      {detail.canViewFullFinance && (
        <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm text-[var(--sf-muted)]">
                {isEn
                  ? `Fund Balance (held by Treasurer ${getMemberName(project.treasurerId)})`
                  : `Số dư quỹ (Thủ quỹ ${getMemberName(project.treasurerId)} đang giữ)`}
              </div>
              <div className="num text-3xl font-bold text-[var(--sf-ink)] mt-0.5">
                {formatMoney(summary.fundBalanceMinor, project.currency, locale)}
              </div>
              {summary.initialFundMinor > 0 && (
                <div className="text-xs text-[var(--sf-muted)] mt-0.5">
                  {isEn ? 'Initial fund' : 'Quỹ gốc'}:{' '}
                  <span className="num font-medium">
                    {formatMoney(summary.initialFundMinor, project.currency, locale)}
                  </span>
                  {' · '}
                  {isEn ? 'Net transactions' : 'Thu/chi quỹ'}:{' '}
                  <span className="num font-medium">
                    {formatSignedMoney(
                      summary.fundBalanceMinor - summary.initialFundMinor,
                      project.currency,
                      locale
                    )}
                  </span>
                </div>
              )}
            </div>
            <div className="text-xs font-semibold text-[var(--sf-pos)] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              {isEn ? 'Balanced ledger' : 'Không có sai lệch số dư'}
            </div>
          </div>

          <FundSparkline points={sparkPoints} currency={project.currency} locale={locale} />
        </section>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[var(--sf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isEn ? 'Search by note or member...' : 'Tìm theo ghi chú hoặc thành viên...'}
            className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
          />
        </div>

        <div
          role="group"
          aria-label={isEn ? 'Transaction type' : 'Loại giao dịch'}
          className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1 overflow-x-auto max-w-full"
        >
          {(['all', 'advance', 'deposit', 'refund'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kindFilter === k}
              onClick={() => setKindFilter(k)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                kindFilter === k
                  ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                  : 'text-[var(--sf-muted)] hover:text-[var(--sf-ink)]'
              }`}
            >
              {k === 'all' ? (isEn ? 'All' : 'Tất cả') : kindLabel(k)}
            </button>
          ))}
        </div>

        {detail.canViewFullFinance && (
          <select
            aria-label={isEn ? 'Member' : 'Thành viên'}
            value={memberFilter}
            onChange={(e) => setMemberFilter(e.target.value)}
            className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
          >
            <option value="all">{isEn ? 'All members' : 'Mọi thành viên'}</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Transactions List */}
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] divide-y divide-[var(--sf-border)]">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Wallet className="w-7 h-7 text-[var(--sf-muted)] mx-auto" />
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn ? 'No fund transactions yet.' : 'Chưa có giao dịch quỹ nào.'}
            </p>
          </div>
        ) : (
          filtered.map((tx) => (
            <div key={tx.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--sf-ink)]">
                  {kindLabel(tx.kind)} · {getMemberName(tx.memberId)}
                </div>
                <div className="text-xs text-[var(--sf-muted)] truncate">
                  {tx.note} · {formatDateTime(tx.createdAt, locale)}
                </div>
              </div>
              <span
                className={`num text-sm font-bold shrink-0 ${
                  tx.kind === 'refund' ? 'text-[var(--sf-neg)]' : 'text-[var(--sf-pos)]'
                }`}
              >
                {tx.kind === 'refund' ? '−' : '+'}
                {formatMoney(tx.amountMinor, project.currency, locale)}
              </span>
            </div>
          ))
        )}
      </div>

      {/* Record Transaction Modal */}
      {showModal && (
        <Modal
          title={isEn ? 'Record Fund Transaction' : 'Ghi nhận giao dịch quỹ'}
          onClose={() => setShowModal(false)}
        >
          <form onSubmit={handleRecord} noValidate className="space-y-4">
            <div>
              <label htmlFor="f-kind" className="block text-sm font-semibold mb-1">
                {isEn ? 'Type' : 'Loại giao dịch'}
              </label>
              <select
                id="f-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as FundKind)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
              >
                <option value="advance">{isEn ? 'Advance' : 'Tạm ứng'}</option>
                <option value="deposit">{isEn ? 'Deposit' : 'Nộp tiền'}</option>
                <option value="refund">{isEn ? 'Refund' : 'Hoàn tiền'}</option>
              </select>
            </div>

            <div>
              <label htmlFor="f-member" className="block text-sm font-semibold mb-1">
                {isEn ? 'Member' : 'Thành viên'}
              </label>
              <select
                id="f-member"
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
              >
                {members
                  .filter((m) => m.status === 'active')
                  .map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label htmlFor="f-amount" className="block text-sm font-semibold mb-1">
                {isEn ? `Amount (${project.currency})` : `Số tiền (${project.currency})`}
              </label>
              <input
                id="f-amount"
                type="text"
                inputMode={isUsd ? 'decimal' : 'numeric'}
                value={amountText}
                onChange={(e) =>
                  setAmountText(
                    isUsd ? e.target.value.replace(/[^\d.]/g, '') : e.target.value.replace(/\D/g, '')
                  )
                }
                placeholder="0"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] num"
              />
            </div>

            <div>
              <label htmlFor="f-note" className="block text-sm font-semibold mb-1">
                {isEn ? 'Note (required)' : 'Ghi chú (bắt buộc)'}
              </label>
              <input
                id="f-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isEn ? 'e.g. Trip advance batch 1' : 'Ví dụ: Ứng tiền đi lại đợt 1'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
              />
            </div>

            {formErr && <p className="text-xs text-[var(--sf-neg)]">{formErr}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[44px] rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
            >
              {saving
                ? isEn
                  ? 'Saving...'
                  : 'Đang lưu...'
                : isEn
                ? 'Save Transaction'
                : 'Lưu giao dịch'}
            </button>
          </form>
        </Modal>
      )}
      {/* Initial Fund Modal (Treasurer only) */}
      {showInitialFundModal && (
        <Modal
          title={isEn ? 'Set Initial Fund (Quỹ gốc)' : 'Nhập Quỹ gốc của dự án'}
          onClose={() => setShowInitialFundModal(false)}
        >
          <form onSubmit={handleSaveInitialFund} noValidate className="space-y-4">
            <p className="text-xs text-[var(--sf-muted)]">
              {isEn
                ? `Starting project fund will reduce each active member's settlement by Quỹ gốc / ${activeMembersCount} members.`
                : `Quỹ gốc là số tiền dự án có sẵn từ đầu. Tiền quyết toán mỗi thành viên sẽ tự động giảm = Quỹ gốc / ${activeMembersCount} thành viên.`}
            </p>
            <div>
              <label htmlFor="f-initial-fund" className="block text-sm font-semibold mb-1">
                {isEn ? `Initial fund (${project.currency})` : `Số tiền Quỹ gốc (${project.currency})`}
              </label>
              <input
                id="f-initial-fund"
                type="text"
                inputMode={isUsd ? 'decimal' : 'numeric'}
                value={initialFundText}
                onChange={(e) =>
                  setInitialFundText(
                    isUsd ? e.target.value.replace(/[^\d.]/g, '') : e.target.value.replace(/\D/g, '')
                  )
                }
                placeholder="0"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] num"
              />
            </div>

            {initialFundErr && <p className="text-xs text-[var(--sf-neg)]">{initialFundErr}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowInitialFundModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="submit"
                disabled={savingInitialFund}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold disabled:opacity-50"
              >
                {savingInitialFund
                  ? isEn
                    ? 'Saving...'
                    : 'Đang lưu...'
                  : isEn
                  ? 'Save Initial Fund'
                  : 'Lưu quỹ gốc'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
