import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Info,
  QrCode,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { PersonalQrModal } from '../components/QrCodeSvg';
import { UserAvatar } from '../components/UserAvatar';
import { api } from '../lib/api';
import { formatMoney, formatSignedMoney } from '../lib/format';
import type { Locale, MemberBalance, ProjectDetailDTO } from '../shared/types';

interface SettlementPageProps {
  detail: ProjectDetailDTO;
  locale: Locale;
  isOffline: boolean;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export const SettlementPage: React.FC<SettlementPageProps> = ({
  detail,
  locale,
  isOffline,
  onRefresh,
  onToast,
}) => {
  const [confirmTarget, setConfirmTarget] = useState<MemberBalance | null>(null);
  const [qrView, setQrView] = useState<{
    displayName: string;
    qrDataUrl: string | null;
    qrUpdatedAt: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const isEn = locale === 'en';
  const { project, balances, summary } = detail;
  const isTreasurer = detail.isTreasurer;
  const isAdminOnly = detail.myRole === 'admin' && !isTreasurer;
  const treasurerName =
    detail.members.find((m) => m.userId === project.treasurerId)?.displayName ?? 'Thủ quỹ';

  const handleOpenQr = async (targetUserId: string) => {
    try {
      const res = await api.getMemberQr(project.id, targetUserId);
      setQrView(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không tải được mã QR');
    }
  };

  const handleConfirmPayment = async () => {
    if (!confirmTarget) return;
    setBusy(true);
    try {
      await api.confirmSettlement(project.id, confirmTarget.userId);
      onToast(
        isEn
          ? `Confirmed settlement for ${confirmTarget.displayName}`
          : `Đã xác nhận thanh toán cho ${confirmTarget.displayName}`
      );
      setConfirmTarget(null);
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi xác nhận');
    } finally {
      setBusy(false);
    }
  };

  const handleRemind = async (member: MemberBalance) => {
    try {
      await api.remindSettlement(project.id, member.userId);
      onToast(
        isEn
          ? `Sent in-app reminder to ${member.displayName}`
          : `Đã gửi nhắc thanh toán qua ứng dụng cho ${member.displayName}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không gửi được nhắc nhở');
    }
  };

  if (isAdminOnly) {
    return (
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center space-y-2">
        <h1 className="text-xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Settlement' : 'Quyết toán'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Project Admins without the Treasurer role do not view settlement numbers.'
            : 'Quản trị viên không kiêm Thủ quỹ không xem chi tiết quyết toán của dự án.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {isEn ? 'Settlement' : 'Quyết toán'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {detail.canViewFullFinance
              ? isEn
                ? 'All project members · advances auto-offset'
                : 'Toàn bộ thành viên · tạm ứng và quỹ tự động cấn trừ'
              : isEn
              ? 'Showing your settlement details only'
              : 'Chỉ hiển thị phần quyết toán của bạn'}
          </p>
        </div>
        <div className="num text-sm font-semibold text-[var(--sf-ink)]">
          {summary.settledNonTreasurerCount}/{summary.totalNonTreasurerCount}{' '}
          {isEn ? 'members settled' : 'thành viên đã xong'}
        </div>
      </div>

      {/* Explanatory callout per R-1.4 */}
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4 text-sm text-[var(--sf-muted)] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[var(--sf-primary)] shrink-0 mt-0.5" />
        <span>
          {summary.initialFundMinor > 0
            ? isEn
              ? 'Calculated automatically by the system: Final Result = (Paid − Share Owed) + Fund Contribution + (Initial Fund / Members). Transfers occur outside the app, then the Treasurer confirms status.'
              : 'Số liệu do hệ thống tính tự động: Kết quả = (Đã chi − Phải chịu) + Đã nộp quỹ + (Quỹ gốc / Số thành viên). Chuyển khoản diễn ra bên ngoài, sau đó Thủ quỹ xác nhận trạng thái.'
            : isEn
            ? 'Calculated automatically by the system: Final Result = (Paid − Share Owed) + Fund Contribution. Transfers occur outside the app, then the Treasurer confirms status.'
            : 'Số liệu do hệ thống tính tự động: Kết quả = (Đã chi − Phải chịu) + Đã nộp quỹ. Chuyển khoản diễn ra bên ngoài, sau đó Thủ quỹ xác nhận trạng thái.'}
        </span>
      </div>

      {/* Member Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {balances.map((b) => {
          const qrRecipientId = b.isTreasurer
            ? b.userId
            : b.netFinalMinor < 0
            ? project.treasurerId
            : b.userId;

          const statusIcon =
            b.status === 'settled' ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--sf-pos)]" />
            ) : b.status === 'adjust' ? (
              <AlertTriangle className="w-4 h-4 text-[var(--sf-warn)]" />
            ) : b.status === 'waiting' ? (
              <Clock className="w-4 h-4 text-[var(--sf-muted)]" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[var(--sf-neg)]" />
            );

          const statusText =
            b.status === 'settled'
              ? b.netFinalMinor === 0 && !b.isTreasurer
                ? isEn
                  ? 'Balanced'
                  : 'Cân bằng'
                : isEn
                ? 'Settled'
                : 'Đã thanh toán'
              : b.status === 'adjust'
              ? isEn
                ? 'Needs Adjustment'
                : 'Cần điều chỉnh'
              : b.status === 'waiting'
              ? isEn
                ? 'Waiting for members'
                : 'Đang chờ các thành viên'
              : isEn
              ? 'Unpaid'
              : 'Chưa thanh toán';

          const statusColor =
            b.status === 'settled'
              ? 'text-[var(--sf-pos)]'
              : b.status === 'adjust'
              ? 'text-[var(--sf-warn)]'
              : b.status === 'waiting'
              ? 'text-[var(--sf-muted)]'
              : 'text-[var(--sf-neg)]';

          // Label for final result per R-1.3 & R-1.4
          let resultLabel = '';
          if (b.isTreasurer) {
            resultLabel =
              b.netFinalMinor >= 0
                ? isEn
                  ? 'Retain in fund'
                  : 'Giữ lại'
                : isEn
                ? 'Treasurer needs to cover'
                : 'Cần bù';
          } else {
            resultLabel =
              b.netFinalMinor >= 0
                ? isEn
                  ? 'Receives back'
                  : 'Được nhận lại'
                : isEn
                ? `Transfer to ${treasurerName}`
                : `Cần chuyển cho ${treasurerName}`;
          }

          return (
            <section
              key={b.userId}
              aria-label={`Quyết toán của ${b.displayName}`}
              className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar name={b.displayName} avatarUrl={b.avatarUrl} />
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--sf-ink)] truncate">
                      {b.displayName}
                    </div>
                    <div className="text-xs text-[var(--sf-muted)]">
                      {b.isTreasurer
                        ? isEn
                          ? 'Treasurer'
                          : 'Thủ quỹ'
                        : b.isActive
                        ? isEn
                          ? 'Member'
                          : 'Thành viên'
                        : isEn
                        ? 'Left project'
                        : 'Đã rời dự án'}
                    </div>
                  </div>
                </div>

                <div className={`inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 ${statusColor}`}>
                  {statusIcon}
                  <span>{statusText}</span>
                </div>
              </div>

              {/* 3-line breakdown per R-1.4 */}
              <div className="border-t border-dashed border-[var(--sf-border)] pt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--sf-muted)]">
                    {isEn ? 'Expense balance (paid − owed)' : 'Chênh lệch chi phí (đã chi − phải chịu)'}
                  </span>
                  <span className="num font-medium text-[var(--sf-ink)]">
                    {formatSignedMoney(b.expenseDiffRaw, project.currency, locale)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--sf-muted)]">
                    {isEn ? 'Fund contribution (advances + deposits − refunds)' : 'Đã nộp quỹ (tạm ứng + nộp − hoàn)'}
                  </span>
                  <span className="num font-medium text-[var(--sf-ink)]">
                    {formatSignedMoney(b.fundContributionMinor, project.currency, locale)}
                  </span>
                </div>

                {summary.initialFundMinor > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--sf-muted)]">
                      {isEn ? 'Initial fund share (Quỹ gốc / members)' : 'Giảm từ quỹ gốc (quỹ gốc / thành viên)'}
                    </span>
                    <span className="num font-medium text-[var(--sf-pos)]">
                      {formatSignedMoney(b.initialFundShareRaw, project.currency, locale)}
                    </span>
                  </div>
                )}

                <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-[var(--sf-border)]">
                  <div>
                    <span className="font-semibold text-[var(--sf-ink)]">{resultLabel}</span>
                    {b.hasRoundingDiff && (
                      <div className="text-xs text-[var(--sf-muted)]">
                        {isEn ? 'Includes rounding adjustment' : 'Đã gồm chênh lệch làm tròn'}
                      </div>
                    )}
                  </div>
                  <span
                    className={`num text-xl font-bold ${
                      b.netFinalMinor >= 0 ? 'text-[var(--sf-pos)]' : 'text-[var(--sf-neg)]'
                    }`}
                  >
                    {formatMoney(Math.abs(b.netFinalMinor), project.currency, locale)}
                  </span>
                </div>
              </div>

              {/* R-1.2 Adjustment delta after expense unlock */}
              {b.status === 'adjust' && b.confirmedNetMinor !== null && (
                <div className="rounded-xl bg-[var(--sf-warn-soft)] p-3 text-xs text-[var(--sf-warn)] space-y-0.5">
                  <div className="font-semibold">
                    {isEn ? 'Balance changed after confirmation' : 'Số tiền thay đổi sau khi đã xác nhận'}
                  </div>
                  <div>
                    {isEn ? 'Previously confirmed: ' : 'Đã xác nhận trước đó: '}
                    <span className="num font-semibold">
                      {formatSignedMoney(b.confirmedNetMinor, project.currency, locale)}
                    </span>
                    {' · '}
                    {isEn ? 'Delta: ' : 'Chênh lệch cần bù/hoàn: '}
                    <span className="num font-semibold">
                      {formatSignedMoney(b.adjustDeltaMinor, project.currency, locale)}
                    </span>
                  </div>
                </div>
              )}

              {/* Actions: R-1.3 Treasurer row has NO Confirm or Remind buttons */}
              {!b.isTreasurer && b.netFinalMinor !== 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenQr(qrRecipientId)}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <QrCode className="w-4 h-4" />
                    {b.netFinalMinor < 0
                      ? isEn
                        ? `QR (${treasurerName})`
                        : `QR nhận tiền (${treasurerName})`
                      : isEn
                      ? `QR (${b.displayName})`
                      : `QR nhận tiền (${b.displayName})`}
                  </button>

                  {isTreasurer && b.status !== 'settled' && !isOffline && (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmTarget(b)}
                        className="min-h-[44px] px-3.5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Check className="w-4 h-4" />
                        {b.status === 'adjust'
                          ? isEn
                            ? 'Confirm Adjustment'
                            : 'Xác nhận phần bù'
                          : isEn
                          ? 'Confirm Payment'
                          : 'Xác nhận'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemind(b)}
                        className="min-h-[44px] px-3.5 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Bell className="w-4 h-4" />
                        {isEn ? 'Remind' : 'Nhắc'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Confirm Settlement Modal */}
      {confirmTarget && (
        <Modal
          title={isEn ? 'Confirm Settlement Payment' : 'Xác nhận thanh toán'}
          onClose={() => setConfirmTarget(null)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-ink)]">
              {isEn ? (
                <>
                  Confirm that <strong>{confirmTarget.displayName}</strong> has{' '}
                  {confirmTarget.netFinalMinor < 0 ? 'transferred' : 'received'}{' '}
                  <strong className="num">
                    {formatMoney(Math.abs(confirmTarget.netFinalMinor), project.currency, locale)}
                  </strong>{' '}
                  outside the app? Partial payments are not supported.
                </>
              ) : (
                <>
                  Xác nhận <strong>{confirmTarget.displayName}</strong> đã{' '}
                  {confirmTarget.netFinalMinor < 0 ? 'chuyển cho Thủ quỹ' : 'được hoàn lại'}{' '}
                  <strong className="num">
                    {formatMoney(Math.abs(confirmTarget.netFinalMinor), project.currency, locale)}
                  </strong>{' '}
                  bên ngoài ứng dụng? Không hỗ trợ thanh toán một phần.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmPayment}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
              >
                {busy ? (isEn ? 'Saving...' : 'Đang lưu...') : isEn ? 'Confirm' : 'Xác nhận'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* QR Modal with R-3.2 7-day warning */}
      {qrView && (
        <PersonalQrModal
          displayName={qrView.displayName}
          qrDataUrl={qrView.qrDataUrl}
          qrUpdatedAt={qrView.qrUpdatedAt}
          locale={locale}
          onClose={() => setQrView(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
