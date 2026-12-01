import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Edit3,
  Image as ImageIcon,
  Lock,
  Plus,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react';
import { ImageViewerModal } from '../components/ImageViewerModal';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { computeExpenseParticipantShares } from '../shared/finance';
import type { Expense, Locale, ProjectDetailDTO } from '../shared/types';

interface ExpensesPageProps {
  detail: ProjectDetailDTO;
  currentUserId: string;
  selectedExpenseId: string | null;
  onSelectExpense: (id: string | null) => void;
  locale: Locale;
  isOffline: boolean;
  onAddNew: () => void;
  onEditExpense: (exp: Expense) => void;
  onCloneExpense: (exp: Expense) => void;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export const ExpensesPage: React.FC<ExpensesPageProps> = ({
  detail,
  currentUserId,
  selectedExpenseId,
  onSelectExpense,
  locale,
  isOffline,
  onAddNew,
  onEditExpense,
  onCloneExpense,
  onRefresh,
  onToast,
}) => {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [payerFilter, setPayerFilter] = useState('all');
  const [participantFilter, setParticipantFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [viewerSrc, setViewerSrc] = useState<{ src: string; alt: string } | null>(null);

  const isEn = locale === 'en';
  const { project, expenses, members } = detail;
  const isOwner = detail.myRole === 'owner';
  const isTreasurer = detail.isTreasurer;
  const isAdminOnly = detail.myRole === 'admin' && !isTreasurer;
  const isActive = detail.myStatus === 'active';

  const getMemberName = (uid: string) =>
    members.find((m) => m.userId === uid)?.displayName ?? 'Thành viên';

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      const payerName = getMemberName(e.payerId);
      const matchQuery =
        e.title.toLowerCase().includes(query.toLowerCase()) ||
        payerName.toLowerCase().includes(query.toLowerCase());
      const matchCat = catFilter === 'all' || e.category === catFilter;
      const matchPayer = payerFilter === 'all' || e.payerId === payerFilter;
      const matchPart =
        participantFilter === 'all' || e.participantIds.includes(participantFilter);
      const matchFrom = !dateFrom || e.spentOn >= dateFrom;
      const matchTo = !dateTo || e.spentOn <= dateTo;
      return matchQuery && matchCat && matchPayer && matchPart && matchFrom && matchTo;
    });
  }, [expenses, query, catFilter, payerFilter, participantFilter, dateFrom, dateTo]);

  const selected = selectedExpenseId
    ? expenses.find((e) => e.id === selectedExpenseId) ?? null
    : null;

  const handleDelete = async (exp: Expense) => {
    try {
      await api.deleteExpense(project.id, exp.id);
      setConfirmDelete(false);
      onSelectExpense(null);
      onToast(isEn ? 'Expense deleted' : 'Đã xóa khoản chi');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể xóa khoản chi');
    }
  };

  const handleUnlock = async (exp: Expense) => {
    try {
      await api.unlockExpense(project.id, exp.id);
      onToast(
        isEn
          ? 'Expense unlocked; settlement recalculated'
          : 'Đã mở khóa khoản chi, hệ thống tự cập nhật quyết toán'
      );
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi mở khóa');
    }
  };

  if (isAdminOnly) {
    return (
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center space-y-2">
        <h1 className="text-xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Expenses Restricted' : 'Danh sách khoản chi'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Project Admins without the Treasurer role do not view expense details.'
            : 'Quản trị viên không kiêm Thủ quỹ không xem chi tiết các khoản chi của dự án.'}
        </p>
      </div>
    );
  }

  // Detail View (Screen 8)
  if (selected) {
    const canModify =
      isActive &&
      project.status !== 'ended' &&
      !selected.lockedAt &&
      (isTreasurer || selected.createdBy === currentUserId);
    const shareInfo = computeExpenseParticipantShares(selected);

    return (
      <div className="space-y-5 max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-[var(--sf-ink)]">{selected.title}</h1>
            <p className="text-sm text-[var(--sf-muted)]">
              {selected.category} · {formatDate(selected.spentOn, locale)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectExpense(null)}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            {isEn ? 'Back' : 'Danh sách'}
          </button>
        </div>

        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-[var(--sf-muted)]">
              {isEn ? 'Amount' : 'Tổng số tiền'}
            </span>
            <span className="num text-2xl font-bold text-[var(--sf-ink)]">
              {formatMoney(selected.amountMinor, project.currency, locale)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm border-t border-[var(--sf-border)] pt-3">
            <div className="flex justify-between sm:block">
              <span className="text-[var(--sf-muted)]">{isEn ? 'Paid by: ' : 'Người trả: '}</span>
              <strong className="text-[var(--sf-ink)]">{getMemberName(selected.payerId)}</strong>
            </div>
            <div className="flex justify-between sm:block">
              <span className="text-[var(--sf-muted)]">
                {isEn ? 'Created by: ' : 'Tạo bởi: '}
              </span>
              <span className="text-[var(--sf-ink)]">
                {getMemberName(selected.createdBy)} · {formatDateTime(selected.createdAt, locale)}
              </span>
            </div>
          </div>

          {selected.lockedAt && (
            <div className="rounded-xl bg-[var(--sf-neg-soft)] text-[var(--sf-neg)] p-3 text-sm flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {isEn
                  ? 'Locked after settlement confirmation or project end.'
                  : 'Đã khóa do dùng trong quyết toán hoặc dự án kết thúc, không sửa/xóa theo luồng thường.'}
              </span>
            </div>
          )}

          {project.expenseLimitMinor !== null &&
            selected.amountMinor > project.expenseLimitMinor && (
              <p className="text-xs text-[var(--sf-warn)]">
                {isEn
                  ? 'Exceeds current limit — you can still edit description or keep/lower the amount.'
                  : 'Khoản chi này vượt hạn mức hiện tại nhưng vẫn sửa được nội dung hoặc giảm số tiền.'}
              </p>
            )}

          <div className="border-t border-dashed border-[var(--sf-border)] pt-4 space-y-2">
            <div className="flex items-center justify-between gap-2 text-sm">
              <h2 className="font-semibold text-[var(--sf-ink)]">
                {shareInfo.totalCompanions > 0
                  ? isEn
                    ? `Split across ${shareInfo.totalUnits} shares (${selected.participantIds.length} + ${shareInfo.totalCompanions} companions)`
                    : `Người chịu chi (${selected.participantIds.length} + ${shareInfo.totalCompanions} đi kèm)`
                  : isEn
                  ? `Split equally (${selected.participantIds.length})`
                  : `Người chịu chi (${selected.participantIds.length})`}
              </h2>
              <span className="text-xs text-[var(--sf-muted)]">
                {shareInfo.totalCompanions > 0
                  ? `${formatMoney(shareInfo.unitShare, project.currency, locale)}${isEn ? ' / person' : ' / người'}`
                  : isEn
                  ? 'Exact split rounded on settlement'
                  : 'Giữ thập phân khi tính nội bộ'}
              </span>
            </div>
            <div className="divide-y divide-[var(--sf-border)]">
              {selected.participantIds.map((pid) => {
                const comp = selected.companionCounts?.[pid] ?? 0;
                const owed = shareInfo.sharesByUserId[pid] ?? 0;
                return (
                  <div key={pid} className="py-2 flex items-center justify-between gap-2 text-sm">
                    <span className="text-[var(--sf-ink)]">
                      {getMemberName(pid)}
                      {pid === selected.payerId
                        ? isEn
                          ? ' (payer)'
                          : ' (người trả)'
                        : ''}
                      {comp > 0 && (
                        <span className="text-xs text-[var(--sf-muted)] ml-1.5">
                          {isEn
                            ? `(+${comp} companion${comp > 1 ? 's' : ''} · ${1 + comp} shares)`
                            : `(+${comp} người đi kèm · ${1 + comp} phần)`}
                        </span>
                      )}
                    </span>
                    <span className="num text-[var(--sf-ink)] font-medium shrink-0">
                      {formatMoney(owed, project.currency, locale)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Attachments */}
          <div className="border-t border-dashed border-[var(--sf-border)] pt-4 space-y-2">
            <div className="text-sm font-semibold text-[var(--sf-ink)]">
              {isEn ? 'Receipts' : 'Ảnh chứng từ'}
            </div>
            {selected.attachments.length === 0 ? (
              <p className="text-xs text-[var(--sf-muted)]">
                {isEn ? 'No receipts attached.' : 'Không có ảnh chứng từ đính kèm.'}
              </p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {selected.attachments.map((att, idx) => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() =>
                      setViewerSrc({
                        src: att.dataUrl,
                        alt: `${selected.title} — Chứng từ ${idx + 1}`,
                      })
                    }
                    className="w-20 h-20 rounded-xl border border-[var(--sf-border)] overflow-hidden hover:border-[var(--sf-primary)] transition-colors bg-[var(--sf-surface-subtle)]"
                  >
                    <img
                      src={att.thumbUrl || att.dataUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Actions */}
          {isActive && (
            <div className="border-t border-[var(--sf-border)] pt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!canModify || isOffline}
                onClick={() => onEditExpense(selected)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] disabled:opacity-45 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-4 h-4" />
                {isEn ? 'Edit' : 'Sửa'}
              </button>
              <button
                type="button"
                disabled={project.status === 'ended' || isOffline}
                onClick={() => onCloneExpense(selected)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] disabled:opacity-45 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Copy className="w-4 h-4" />
                {isEn ? 'Duplicate' : 'Sao chép'}
              </button>
              <button
                type="button"
                disabled={!canModify || isOffline}
                onClick={() => setConfirmDelete(true)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-neg)] hover:bg-[var(--sf-neg-soft)] disabled:opacity-45 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" />
                {isEn ? 'Delete' : 'Xóa'}
              </button>
              {selected.lockedAt && isOwner && project.status !== 'ended' && !isOffline && (
                <button
                  type="button"
                  onClick={() => handleUnlock(selected)}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Unlock className="w-4 h-4" />
                  {isEn ? 'Unlock (Owner)' : 'Mở khóa (Chủ DA)'}
                </button>
              )}
            </div>
          )}
        </div>

        {confirmDelete && (
          <Modal
            title={isEn ? 'Delete expense?' : 'Xóa khoản chi?'}
            onClose={() => setConfirmDelete(false)}
          >
            <p className="text-sm text-[var(--sf-muted)] mb-5">
              {isEn
                ? 'This replaces current figures immediately without keeping edit history.'
                : 'Dữ liệu cũ sẽ bị xóa vĩnh viễn và hệ thống tự động tính lại quyết toán.'}
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(selected)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-neg)] text-white text-sm font-semibold"
              >
                {isEn ? 'Delete' : 'Xác nhận xóa'}
              </button>
            </div>
          </Modal>
        )}

        {viewerSrc && (
          <ImageViewerModal
            src={viewerSrc.src}
            alt={viewerSrc.alt}
            onClose={() => setViewerSrc(null)}
          />
        )}
      </div>
    );
  }

  // List View (Screen 6)
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {isEn ? 'Expenses' : 'Khoản chi'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {filtered.length} {isEn ? 'items · newest first' : 'khoản chi · mới nhất trước'}
          </p>
        </div>
        {isActive && project.status !== 'ended' && (
          <button
            type="button"
            disabled={isOffline}
            onClick={onAddNew}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {isEn ? 'Add Expense' : 'Thêm khoản chi'}
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search className="w-4 h-4 text-[var(--sf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isEn ? 'Search description or payer...' : 'Tìm nội dung hoặc người trả...'
            }
            className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
          />
        </div>
        <select
          aria-label={isEn ? 'Category' : 'Danh mục'}
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
        >
          <option value="all">{isEn ? 'All categories' : 'Tất cả danh mục'}</option>
          {project.categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label={isEn ? 'Payer' : 'Người trả'}
          value={payerFilter}
          onChange={(e) => setPayerFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
        >
          <option value="all">{isEn ? 'Any payer' : 'Mọi người trả'}</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.displayName}
            </option>
          ))}
        </select>
        <select
          aria-label={isEn ? 'Participant' : 'Người chịu'}
          value={participantFilter}
          onChange={(e) => setParticipantFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
        >
          <option value="all">{isEn ? 'Any participant' : 'Mọi người chịu'}</option>
          {members.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.displayName}
            </option>
          ))}
        </select>
      </div>

      {/* Optional Date Range */}
      <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--sf-muted)]">
        <span>{isEn ? 'Date range:' : 'Khoảng ngày:'}</span>
        <input
          type="date"
          aria-label="Từ ngày"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="min-h-[38px] px-2.5 rounded-lg border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
        />
        <span>–</span>
        <input
          type="date"
          aria-label="Đến ngày"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="min-h-[38px] px-2.5 rounded-lg border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
        />
        {(dateFrom || dateTo || catFilter !== 'all' || payerFilter !== 'all' || participantFilter !== 'all' || query) && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCatFilter('all');
              setPayerFilter('all');
              setParticipantFilter('all');
              setDateFrom('');
              setDateTo('');
            }}
            className="text-[var(--sf-primary)] font-semibold hover:underline px-2"
          >
            {isEn ? 'Reset filters' : 'Xóa bộ lọc'}
          </button>
        )}
      </div>

      {/* List */}
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] divide-y divide-[var(--sf-border)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[var(--sf-muted)]">
            {isEn ? 'No matching expenses found.' : 'Chưa có khoản chi phù hợp.'}
          </div>
        ) : (
          filtered.map((exp) => {
            const { totalCompanions } = computeExpenseParticipantShares(exp);
            return (
              <button
                key={exp.id}
                type="button"
                onClick={() => onSelectExpense(exp.id)}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--sf-surface-subtle)] transition-colors min-h-[60px]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-[var(--sf-ink)] truncate">
                      {exp.title}
                    </span>
                    {exp.lockedAt && <Lock className="w-3.5 h-3.5 text-[var(--sf-muted)] shrink-0" />}
                    {exp.attachments.length > 0 && (
                      <ImageIcon className="w-3.5 h-3.5 text-[var(--sf-muted)] shrink-0" />
                    )}
                  </div>
                  <div className="text-xs text-[var(--sf-muted)] truncate">
                    {exp.category} · {getMemberName(exp.payerId)} {isEn ? 'paid' : 'trả'} ·{' '}
                    {totalCompanions > 0
                      ? isEn
                        ? `${exp.participantIds.length} + ${totalCompanions} comp.`
                        : `${exp.participantIds.length} + ${totalCompanions} đi kèm`
                      : `${exp.participantIds.length} ${isEn ? 'split' : 'người'}`}{' '}
                    · {formatDate(exp.spentOn, locale)}
                  </div>
                </div>
                <span className="num text-sm font-semibold text-[var(--sf-ink)] shrink-0">
                  {formatMoney(exp.amountMinor, project.currency, locale)}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
