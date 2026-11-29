import React, { useState } from 'react';
import { CheckCircle2, Scale, X } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import type { Locale, ProjectDetailDTO } from '../shared/types';

interface HandoverPageProps {
  detail: ProjectDetailDTO;
  currentUserId: string;
  locale: Locale;
  isOffline: boolean;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export const HandoverPage: React.FC<HandoverPageProps> = ({
  detail,
  currentUserId,
  locale,
  isOffline,
  onRefresh,
  onToast,
}) => {
  const isEn = locale === 'en';
  const { project, members, summary, handover } = detail;
  const activeCandidates = members.filter(
    (m) => m.status === 'active' && m.userId !== project.treasurerId
  );
  const [toUserId, setToUserId] = useState(activeCandidates[0]?.userId ?? '');
  const [reconcileChecked, setReconcileChecked] = useState(false);

  const canStart = detail.myRole === 'owner' || detail.isTreasurer;
  const getName = (uid: string) =>
    members.find((m) => m.userId === uid)?.displayName ?? 'Thành viên';

  const currentStep = !handover
    ? 0
    : !handover.reconciledAt
    ? 1
    : !handover.fromConfirmedAt
    ? 2
    : 3;

  const steps = isEn
    ? ['Select new Treasurer', 'Reconcile fund balance', 'Old Treasurer confirms', 'New Treasurer accepts']
    : ['Chọn Thủ quỹ mới', 'Đối chiếu số dư', 'Thủ quỹ cũ xác nhận', 'Thủ quỹ mới tiếp nhận'];

  const handleStart = async () => {
    if (!toUserId) return;
    try {
      await api.startHandover(project.id, toUserId);
      onToast(
        isEn
          ? 'Handover initiated; fund temporarily locked'
          : 'Đã khởi tạo bàn giao Thủ quỹ (quỹ tạm khóa)'
      );
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi khởi tạo bàn giao');
    }
  };

  const handleStep = async (action: 'reconcile' | 'confirm_old' | 'confirm_new' | 'cancel') => {
    if (!handover) return;
    try {
      await api.stepHandover(project.id, handover.id, action);
      onToast(
        action === 'confirm_new'
          ? isEn
            ? 'Handover complete!'
            : 'Bàn giao Thủ quỹ hoàn tất!'
          : action === 'cancel'
          ? isEn
            ? 'Handover cancelled'
            : 'Đã hủy bàn giao'
          : isEn
          ? 'Step confirmed'
          : 'Đã xác nhận bước bàn giao'
      );
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể thực hiện bước này');
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Treasurer Handover' : 'Bàn giao Thủ quỹ'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Only one primary Treasurer at a time. Current Treasurer: '
            : 'Tại một thời điểm chỉ có một Thủ quỹ chính. Thủ quỹ hiện tại: '}
          <strong className="text-[var(--sf-ink)]">{getName(project.treasurerId)}</strong>
        </p>
      </div>

      {/* Stepper bar */}
      <div
        role="progressbar"
        aria-valuenow={currentStep + 1}
        aria-valuemin={1}
        aria-valuemax={4}
        className="grid grid-cols-4 gap-2"
      >
        {steps.map((label, idx) => (
          <div key={label} className="space-y-1.5">
            <div
              className={`h-1.5 rounded-full ${
                idx <= currentStep ? 'bg-[var(--sf-primary)]' : 'bg-[var(--sf-border)]'
              }`}
            />
            <div className="text-xs text-[var(--sf-muted)] truncate">
              {idx + 1}. {label}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
        {!handover ? (
          <>
            <div className="flex items-center gap-2 text-base font-bold text-[var(--sf-ink)]">
              <Scale className="w-5 h-5 text-[var(--sf-primary)]" />
              <h2>
                {isEn ? 'Step 1/4: Select new Treasurer' : 'Bước 1/4: Chọn Thủ quỹ mới'}
              </h2>
            </div>
            {activeCandidates.length === 0 ? (
              <p className="text-sm text-[var(--sf-muted)]">
                {isEn
                  ? 'Invite another active member before handing over the Treasurer role.'
                  : 'Cần có ít nhất một thành viên đang hoạt động khác để bàn giao.'}
              </p>
            ) : !canStart ? (
              <p className="text-sm text-[var(--sf-muted)]">
                {isEn
                  ? 'Only the Project Owner or current Treasurer can initiate a handover.'
                  : 'Chỉ Chủ dự án hoặc Thủ quỹ hiện tại mới khởi tạo được bàn giao.'}
              </p>
            ) : (
              <>
                <select
                  aria-label="Chọn Thủ quỹ mới"
                  value={toUserId}
                  onChange={(e) => setToUserId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)]"
                >
                  {activeCandidates.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[var(--sf-muted)]">
                  {isEn
                    ? 'Initiating handover temporarily locks fund transactions until completed or cancelled (auto-expires after 7 days).'
                    : 'Khi bắt đầu bàn giao, quỹ tạm thời bị khóa cho đến khi hoàn tất hoặc hủy (tự hết hạn sau 7 ngày).'}
                </p>
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={handleStart}
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
                >
                  {isEn ? 'Start Handover' : 'Bắt đầu bàn giao'}
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--sf-ink)]">
                {isEn
                  ? `Step ${currentStep + 1}/4: ${steps[currentStep]}`
                  : `Bước ${currentStep + 1}/4: ${steps[currentStep]}`}
              </h2>
              <span className="text-xs text-[var(--sf-muted)]">
                {isEn ? 'Expires: ' : 'Hết hạn: '}
                {formatDateTime(handover.expiresAt, locale)}
              </span>
            </div>

            <div className="text-sm text-[var(--sf-muted)]">
              {getName(handover.fromUserId)} → <strong className="text-[var(--sf-ink)]">{getName(handover.toUserId)}</strong>
            </div>

            {currentStep === 1 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm rounded-xl bg-[var(--sf-surface-subtle)] p-3.5">
                  <span>{isEn ? 'System Fund Balance' : 'Số dư quỹ trên hệ thống'}</span>
                  <strong className="num text-base text-[var(--sf-ink)]">
                    {formatMoney(summary.fundBalanceMinor, project.currency, locale)}
                  </strong>
                </div>
                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reconcileChecked}
                    onChange={(e) => setReconcileChecked(e.target.checked)}
                    className="w-5 h-5 accent-[var(--sf-primary)]"
                  />
                  <span>
                    {isEn
                      ? 'I have verified physical cash / bank balance matches system balance'
                      : 'Tôi đã đối chiếu tiền mặt / tài khoản thực tế khớp với số dư hệ thống'}
                  </span>
                </label>
                <button
                  type="button"
                  disabled={!reconcileChecked || isOffline}
                  onClick={() => handleStep('reconcile')}
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold disabled:opacity-45"
                >
                  {isEn ? 'Confirm Reconciliation' : 'Xác nhận đối chiếu'}
                </button>
              </div>
            )}

            {currentStep === 2 && (
              <div className="space-y-3">
                <p className="text-sm text-[var(--sf-ink)]">
                  {isEn
                    ? `${getName(handover.fromUserId)} confirms handing over the fund to ${getName(handover.toUserId)}.`
                    : `${getName(handover.fromUserId)} xác nhận bàn giao quỹ cho ${getName(handover.toUserId)}.`}
                </p>
                {(currentUserId === handover.fromUserId || detail.myRole === 'owner') && (
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => handleStep('confirm_old')}
                    className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
                  >
                    {isEn ? 'Confirm Handover (Old Treasurer)' : 'Xác nhận bàn giao (Thủ quỹ cũ)'}
                  </button>
                )}
              </div>
            )}

            {currentStep === 3 && (
              <div className="space-y-3">
                <p className="text-sm text-[var(--sf-ink)]">
                  {isEn
                    ? `${getName(handover.toUserId)} confirms receipt of the fund and Treasurer role.`
                    : `${getName(handover.toUserId)} xác nhận đã nhận bàn giao quỹ và vai trò Thủ quỹ.`}
                </p>
                {(currentUserId === handover.toUserId || detail.myRole === 'owner') && (
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => handleStep('confirm_new')}
                    className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isEn ? 'Accept Treasurer Role' : 'Xác nhận tiếp nhận Thủ quỹ'}
                  </button>
                )}
              </div>
            )}

            {(currentUserId === handover.fromUserId || detail.myRole === 'owner') && (
              <div className="pt-3 border-t border-[var(--sf-border)]">
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={() => handleStep('cancel')}
                  className="min-h-[40px] px-3.5 rounded-xl border border-[var(--sf-border)] text-xs font-semibold text-[var(--sf-neg)] inline-flex items-center gap-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                  {isEn ? 'Cancel Handover' : 'Hủy bàn giao'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
