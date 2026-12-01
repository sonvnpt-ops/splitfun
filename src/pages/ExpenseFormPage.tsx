import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, ImagePlus, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatMoney } from '../lib/format';
import { processImageFile } from '../lib/imageUtils';
import {
  computeExpenseParticipantShares,
  normalizeCompanionCounts,
} from '../shared/finance';
import type { Expense, ExpenseAttachment, Locale, ProjectDetailDTO } from '../shared/types';

interface ExpenseFormPageProps {
  detail: ProjectDetailDTO;
  currentUserId: string;
  editingExpense: Expense | null;
  cloningExpense: Expense | null;
  locale: Locale;
  isOffline: boolean;
  onCancel: () => void;
  onSaved: () => void;
  onToast: (msg: string) => void;
}

export const ExpenseFormPage: React.FC<ExpenseFormPageProps> = ({
  detail,
  currentUserId,
  editingExpense,
  cloningExpense,
  locale,
  isOffline,
  onCancel,
  onSaved,
  onToast,
}) => {
  const isEn = locale === 'en';
  const { project, members } = detail;
  const activeMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);

  const source = editingExpense ?? cloningExpense;
  const isUsd = project.currency === 'USD';

  const [title, setTitle] = useState(
    editingExpense ? editingExpense.title : cloningExpense ? `${cloningExpense.title} (bản sao)` : ''
  );
  const [amountText, setAmountText] = useState(() => {
    if (!source) return '';
    return isUsd ? (source.amountMinor / 100).toFixed(2) : String(source.amountMinor);
  });
  const [spentOn, setSpentOn] = useState(
    editingExpense?.spentOn ?? new Date().toISOString().slice(0, 10)
  );
  const [category, setCategory] = useState(
    source?.category ?? project.categories[0] ?? 'Chi phí khác'
  );
  const [payerId, setPayerId] = useState(() => {
    if (source && activeMembers.some((m) => m.userId === source.payerId)) return source.payerId;
    return activeMembers.some((m) => m.userId === currentUserId)
      ? currentUserId
      : activeMembers[0]?.userId ?? '';
  });
  const [participantIds, setParticipantIds] = useState<string[]>(() => {
    if (editingExpense) return [...editingExpense.participantIds];
    if (cloningExpense) {
      const activeSet = new Set(activeMembers.map((m) => m.userId));
      return cloningExpense.participantIds.filter((id) => activeSet.has(id));
    }
    return activeMembers.map((m) => m.userId);
  });
  const [companionCounts, setCompanionCounts] = useState<Record<string, number>>(() => {
    if (editingExpense) {
      return normalizeCompanionCounts(editingExpense.participantIds, editingExpense.companionCounts);
    }
    if (cloningExpense) {
      const activeSet = new Set(activeMembers.map((m) => m.userId));
      const kept = cloningExpense.participantIds.filter((id) => activeSet.has(id));
      return normalizeCompanionCounts(kept, cloningExpense.companionCounts);
    }
    return {};
  });
  const [attachments, setAttachments] = useState<ExpenseAttachment[]>(
    editingExpense ? [...editingExpense.attachments] : []
  );
  const [imgError, setImgError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // R-2.1 Idempotency token generated once when opening form
  const clientRequestIdRef = useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`
  );
  const summaryRef = useRef<HTMLDivElement>(null);

  const parsedAmountMinor = useMemo(() => {
    if (isUsd) {
      const n = Number(amountText.replace(/[^\d.]/g, ''));
      return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
    }
    const digits = amountText.replace(/\D/g, '');
    return digits ? Number(digits) : 0;
  }, [amountText, isUsd]);

  const errors: Record<string, string> = {};
  if (!title.trim()) {
    errors.title = isEn ? 'Enter expense description' : 'Nhập nội dung khoản chi';
  }
  if (parsedAmountMinor <= 0) {
    errors.amount = isEn ? 'Enter amount greater than 0' : 'Nhập số tiền lớn hơn 0';
  } else if (project.expenseLimitMinor !== null) {
    if (editingExpense) {
      // R-2.3: only reject if new > limit AND new > old
      if (
        parsedAmountMinor > project.expenseLimitMinor &&
        parsedAmountMinor > editingExpense.amountMinor
      ) {
        errors.amount = isEn
          ? `Cannot increase above limit (${formatMoney(project.expenseLimitMinor, project.currency, locale)})`
          : `Không được tăng số tiền vượt hạn mức (${formatMoney(project.expenseLimitMinor, project.currency, locale)})`;
      }
    } else if (parsedAmountMinor > project.expenseLimitMinor) {
      errors.amount = isEn
        ? `Exceeds per-expense limit of ${formatMoney(project.expenseLimitMinor, project.currency, locale)}`
        : `Vượt hạn mức ${formatMoney(project.expenseLimitMinor, project.currency, locale)} cho mỗi khoản chi`;
    }
  }
  if (participantIds.length === 0) {
    errors.participants = isEn
      ? 'Select at least one participant'
      : 'Chọn ít nhất một thành viên chịu chi';
  } else if (!participantIds.includes(payerId)) {
    const payerName = members.find((m) => m.userId === payerId)?.displayName ?? '';
    errors.participants = isEn
      ? `${payerName} is the payer and must be included in participants`
      : `${payerName} là người thanh toán nên phải nằm trong danh sách chịu chi`;
  }

  const toggleParticipant = (uid: string) => {
    setParticipantIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const updateCompanionCount = (uid: string, nextVal: number) => {
    const safe = Math.max(0, Math.floor(nextVal));
    setCompanionCounts((prev) => {
      const copy = { ...prev };
      if (safe === 0) delete copy[uid];
      else copy[uid] = safe;
      return copy;
    });
  };

  const shareSummary = useMemo(
    () =>
      computeExpenseParticipantShares({
        amountMinor: parsedAmountMinor,
        participantIds,
        companionCounts,
      }),
    [parsedAmountMinor, participantIds, companionCounts]
  );

  const handleSelectAll = () => {
    const allActiveIds = activeMembers.map((m) => m.userId);
    if (editingExpense) {
      // Keep any historical inactive members if already selected, toggle active ones
      const inactiveKept = participantIds.filter((id) => !allActiveIds.includes(id));
      const allActiveSelected = allActiveIds.every((id) => participantIds.includes(id));
      setParticipantIds(allActiveSelected ? inactiveKept : [...inactiveKept, ...allActiveIds]);
    } else {
      setParticipantIds(participantIds.length === allActiveIds.length ? [] : allActiveIds);
    }
  };

  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImgError('');
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const added: ExpenseAttachment[] = [];
    for (const f of files) {
      if (attachments.length + added.length >= 3) {
        setImgError(isEn ? 'Maximum 3 attachments per expense' : 'Tối đa 3 ảnh cho mỗi khoản chi');
        break;
      }
      try {
        const proc = await processImageFile(f, 'receipt');
        added.push({
          id: 'att-' + Math.random().toString(36).slice(2, 9),
          ...proc,
        });
      } catch (err) {
        setImgError(err instanceof Error ? err.message : 'Lỗi xử lý ảnh');
      }
    }
    if (added.length > 0) setAttachments((prev) => [...prev, ...added]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError(null);
    if (Object.keys(errors).length > 0) {
      setTimeout(() => summaryRef.current?.focus(), 0);
      return;
    }

    const normalizedCompanions = normalizeCompanionCounts(participantIds, companionCounts);

    setSaving(true);
    try {
      if (editingExpense) {
        await api.updateExpense(project.id, editingExpense.id, {
          spentOn,
          title: title.trim(),
          category,
          amountMinor: parsedAmountMinor,
          payerId,
          participantIds,
          companionCounts: normalizedCompanions,
          attachments,
        });
        onToast(isEn ? 'Expense updated' : `Đã cập nhật “${title.trim()}”`);
      } else {
        await api.createExpense(project.id, {
          spentOn,
          title: title.trim(),
          category,
          amountMinor: parsedAmountMinor,
          payerId,
          participantIds,
          companionCounts: normalizedCompanions,
          attachments,
          clientRequestId: clientRequestIdRef.current,
        });
        onToast(isEn ? 'Expense saved' : `Đã lưu khoản chi “${title.trim()}”`);
      }
      onSaved();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Không thể lưu khoản chi');
    } finally {
      setSaving(false);
    }
  };

  // List of members to display in checkbox grid (active members + any historical inactive members already in editingExpense)
  const displayMembers = useMemo(() => {
    if (!editingExpense) return activeMembers;
    const activeIds = new Set(activeMembers.map((m) => m.userId));
    const historical = members.filter(
      (m) => !activeIds.has(m.userId) && editingExpense.participantIds.includes(m.userId)
    );
    return [...activeMembers, ...historical];
  }, [activeMembers, members, editingExpense]);

  const errorList = Object.entries(errors);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {editingExpense
              ? isEn
                ? 'Edit Expense'
                : 'Sửa khoản chi'
              : cloningExpense
              ? isEn
                ? 'Duplicate Expense'
                : 'Sao chép khoản chi'
              : isEn
              ? 'Add Expense'
              : 'Thêm khoản chi'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {project.expenseLimitMinor !== null
              ? `${isEn ? 'Per-expense limit' : 'Hạn mức mỗi khoản'}: ${formatMoney(project.expenseLimitMinor, project.currency, locale)}`
              : isEn
              ? 'No per-expense limit'
              : 'Không giới hạn hạn mức mỗi khoản'}
          </p>
        </div>
      </div>

      {submitted && errorList.length > 0 && (
        <div
          ref={summaryRef}
          tabIndex={-1}
          role="alert"
          className="rounded-2xl border-2 border-[var(--sf-neg)] bg-[var(--sf-neg-soft)] p-4 text-sm text-[var(--sf-neg)] space-y-1.5"
        >
          <p className="font-bold">
            {isEn
              ? `Please fix ${errorList.length} field(s) before saving:`
              : `Cần sửa ${errorList.length} mục trước khi lưu:`}
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {errorList.map(([k, msg]) => (
              <li key={k}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 dark:border-red-800 bg-[var(--sf-neg-soft)] p-3 text-sm text-[var(--sf-neg)] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Left: Core Fields & Attachments */}
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
          <div>
            <label
              htmlFor="exp-title"
              className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
            >
              {isEn ? 'Description' : 'Nội dung khoản chi'}
            </label>
            <input
              id="exp-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isEn ? 'e.g. Night market dinner' : 'Ví dụ: Ăn tối chợ đêm'}
              aria-invalid={submitted && Boolean(errors.title)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
            />
            {submitted && errors.title && (
              <p className="text-xs text-[var(--sf-neg)] mt-1">{errors.title}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="exp-amount"
              className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
            >
              {isEn ? `Amount (${project.currency})` : `Số tiền (${project.currency})`}
            </label>
            <input
              id="exp-amount"
              type="text"
              inputMode={isUsd ? 'decimal' : 'numeric'}
              value={
                isUsd
                  ? amountText
                  : parsedAmountMinor > 0
                  ? new Intl.NumberFormat('vi-VN').format(parsedAmountMinor)
                  : ''
              }
              onChange={(e) => {
                if (isUsd) setAmountText(e.target.value.replace(/[^\d.]/g, ''));
                else setAmountText(e.target.value.replace(/\D/g, ''));
              }}
              placeholder={isUsd ? '0.00' : '0'}
              aria-invalid={submitted && Boolean(errors.amount)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] num text-lg font-semibold"
            />
            {submitted && errors.amount && (
              <p className="text-xs text-[var(--sf-neg)] mt-1">{errors.amount}</p>
            )}
            {editingExpense &&
              project.expenseLimitMinor !== null &&
              editingExpense.amountMinor > project.expenseLimitMinor && (
                <p className="text-xs text-[var(--sf-muted)] mt-1">
                  {isEn
                    ? 'Current expense exceeds project limit; you may keep or reduce the amount.'
                    : 'Khoản chi cũ vượt hạn mức mới: bạn vẫn giữ nguyên hoặc giảm số tiền được.'}
                </p>
              )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="exp-date"
                className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
              >
                {isEn ? 'Date' : 'Ngày'}
              </label>
              <input
                id="exp-date"
                type="date"
                value={spentOn}
                onChange={(e) => setSpentOn(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
              />
            </div>

            <div>
              <label
                htmlFor="exp-cat"
                className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
              >
                {isEn ? 'Category' : 'Danh mục'}
              </label>
              <select
                id="exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
              >
                {project.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="exp-payer"
                className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
              >
                {isEn ? 'Paid by' : 'Người trả'}
              </label>
              <select
                id="exp-payer"
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
              >
                {activeMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Attachments */}
          <div className="space-y-2 pt-1">
            <span className="block text-sm font-semibold text-[var(--sf-ink)]">
              {isEn
                ? 'Receipts (optional, max 3 images, 5 MB each)'
                : 'Chứng từ (tùy chọn, tối đa 3 ảnh, 5 MB/ảnh)'}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {attachments.map((att, idx) => (
                <div
                  key={att.id}
                  className="relative w-20 h-20 rounded-xl border border-[var(--sf-border)] overflow-hidden bg-[var(--sf-surface-subtle)]"
                >
                  <img
                    src={att.thumbUrl || att.dataUrl}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label={`Xóa ảnh ${idx + 1}`}
                    onClick={() => setAttachments(attachments.filter((x) => x.id !== att.id))}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-950/75 text-white flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {attachments.length < 3 && (
                <label className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0">
                  <ImagePlus className="w-4 h-4" />
                  {isEn ? 'Add receipt' : 'Thêm ảnh'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                    multiple
                    hidden
                    onChange={handlePickFiles}
                  />
                </label>
              )}
            </div>
            {imgError && <p className="text-xs text-[var(--sf-neg)]">{imgError}</p>}
            <p className="text-xs text-[var(--sf-muted)]">
              {isEn
                ? 'GPS/EXIF metadata is stripped automatically before upload.'
                : 'Ảnh được tự động xóa metadata vị trí (EXIF/GPS) trước khi lưu.'}
            </p>
          </div>
        </div>

        {/* Right: Participants Split */}
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--sf-ink)]">
              {isEn ? 'Who shares this expense?' : 'Ai chịu khoản này?'}
            </h2>
            <button
              type="button"
              onClick={handleSelectAll}
              className="min-h-[38px] px-3 rounded-lg border border-[var(--sf-border)] text-xs font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] whitespace-nowrap shrink-0"
            >
              {activeMembers.every((m) => participantIds.includes(m.userId))
                ? isEn
                  ? 'Deselect all'
                  : 'Bỏ chọn tất cả'
                : isEn
                ? 'Select all'
                : 'Chọn tất cả'}
            </button>
          </div>

          <p className="text-xs text-[var(--sf-muted)]">
            {isEn
              ? 'Companions default to 0. Increasing companions includes their share in that member’s total.'
              : 'Mỗi thành viên chịu chi mặc định có 0 người đi kèm; nếu tăng lên, tiền sẽ chia đều theo tổng số người và thành viên đó chịu cả phần của người đi kèm.'}
          </p>

          <div className="space-y-2">
            {displayMembers.map((m) => {
              const checked = participantIds.includes(m.userId);
              const compCount = checked ? Math.max(0, Math.floor(companionCounts[m.userId] ?? 0)) : 0;
              const units = 1 + compCount;
              const perShare = checked ? shareSummary.sharesByUserId[m.userId] ?? 0 : 0;
              return (
                <div
                  key={m.userId}
                  className={`flex flex-wrap items-center justify-between gap-2.5 min-h-[52px] px-3.5 py-2 rounded-xl border transition-colors ${
                    checked
                      ? 'border-[var(--sf-primary)] bg-[var(--sf-primary-soft)]'
                      : 'border-[var(--sf-border)] bg-[var(--sf-surface)]'
                  }`}
                >
                  <label className="flex items-center gap-3 cursor-pointer flex-1 min-w-[160px]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleParticipant(m.userId)}
                      className="w-5 h-5 accent-[var(--sf-primary)] shrink-0"
                    />
                    <span className="text-sm font-medium text-[var(--sf-ink)]">
                      {m.displayName}
                      {m.userId === payerId ? (isEn ? ' (payer)' : ' (người trả)') : ''}
                      {m.status !== 'active' ? (isEn ? ' (left)' : ' (đã rời)') : ''}
                    </span>
                  </label>

                  {checked && (
                    <div className="flex items-center gap-3 ml-auto">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-[var(--sf-muted)]">
                          {isEn ? 'Companions:' : 'Đi kèm:'}
                        </span>
                        <button
                          type="button"
                          aria-label={
                            isEn
                              ? `Decrease companions for ${m.displayName}`
                              : `Giảm người đi kèm của ${m.displayName}`
                          }
                          disabled={compCount <= 0}
                          onClick={() => updateCompanionCount(m.userId, compCount - 1)}
                          className="w-8 h-8 rounded-lg border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-bold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] disabled:opacity-35 inline-flex items-center justify-center"
                        >
                          -
                        </button>
                        <span
                          aria-label={isEn ? 'Companion count' : 'Số người đi kèm'}
                          className="num w-6 text-center text-sm font-semibold text-[var(--sf-ink)]"
                        >
                          {compCount}
                        </span>
                        <button
                          type="button"
                          aria-label={
                            isEn
                              ? `Increase companions for ${m.displayName}`
                              : `Tăng người đi kèm của ${m.displayName}`
                          }
                          onClick={() => updateCompanionCount(m.userId, compCount + 1)}
                          className="w-8 h-8 rounded-lg border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-bold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center justify-center"
                        >
                          +
                        </button>
                      </div>

                      {parsedAmountMinor > 0 && (
                        <div className="text-right min-w-[82px]">
                          <div className="num text-sm font-semibold text-[var(--sf-ink)]">
                            {formatMoney(perShare, project.currency, locale)}
                          </div>
                          {compCount > 0 && (
                            <div className="text-[11px] text-[var(--sf-muted)]">
                              {isEn ? `${units} shares` : `${units} phần`}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {submitted && errors.participants && (
            <p className="text-xs text-[var(--sf-neg)]">{errors.participants}</p>
          )}

          <div className="border-t border-dashed border-[var(--sf-border)] pt-3 space-y-1">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-[var(--sf-muted)]">
                {shareSummary.totalCompanions > 0
                  ? isEn
                    ? `Split across ${shareSummary.totalUnits} shares (${participantIds.length} + ${shareSummary.totalCompanions} companions)`
                    : `Chia đều ${shareSummary.totalUnits} phần (${participantIds.length} thành viên + ${shareSummary.totalCompanions} đi kèm)`
                  : isEn
                  ? `Split equally among ${participantIds.length}`
                  : `Chia đều cho ${participantIds.length} người`}
              </span>
              <span className="num font-bold text-[var(--sf-ink)] shrink-0">
                {shareSummary.totalUnits > 0 && parsedAmountMinor > 0
                  ? `${formatMoney(shareSummary.unitShare, project.currency, locale)}${
                      shareSummary.totalCompanions > 0 ? (isEn ? ' / person' : ' / người') : ''
                    }`
                  : '—'}
              </span>
            </div>
            <p className="text-xs text-[var(--sf-muted)]">
              {isEn
                ? 'Decimals are preserved internally and rounded only in final settlement.'
                : 'Hệ thống giữ phần thập phân nội bộ, chỉ làm tròn khi hiển thị quyết toán.'}
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Sticky Actions */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] px-5 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)]"
        >
          {isEn ? 'Cancel' : 'Hủy'}
        </button>
        <button
          type="submit"
          disabled={saving || isOffline}
          className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 disabled:opacity-50 inline-flex items-center gap-2"
        >
          <Check className="w-4 h-4" />
          {saving
            ? isEn
              ? 'Saving...'
              : 'Đang lưu...'
            : editingExpense
            ? isEn
              ? 'Save Changes'
              : 'Lưu thay đổi'
            : isEn
            ? 'Save Expense'
            : 'Lưu khoản chi'}
        </button>
      </div>
    </form>
  );
};
