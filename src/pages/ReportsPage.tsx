import React, { useState } from 'react';
import { Copy, Eye, Link2, ShieldOff } from 'lucide-react';
import { api } from '../lib/api';
import { formatMoney, formatSignedMoney } from '../lib/format';
import type { Locale, ProjectDetailDTO } from '../shared/types';

interface ReportsPageProps {
  detail: ProjectDetailDTO;
  locale: Locale;
  isOffline: boolean;
  readOnlyTokenMode?: boolean;
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  detail,
  locale,
  isOffline,
  readOnlyTokenMode = false,
  onRefresh,
  onToast,
}) => {
  const [previewReadOnly, setPreviewReadOnly] = useState(readOnlyTokenMode);
  const isEn = locale === 'en';
  const { project, summary, balances, categoryBreakdown, reportLinks } = detail;
  const canManageLinks =
    !readOnlyTokenMode && (detail.myRole === 'owner' || detail.isTreasurer);
  const activeLink = reportLinks[0];

  const handleCreateLink = async () => {
    try {
      await api.createReportLink(project.id);
      onToast(isEn ? 'Created read-only report link' : 'Đã tạo link báo cáo chỉ đọc');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi tạo link');
    }
  };

  const handleRevokeLink = async (linkId: string) => {
    try {
      await api.revokeReportLink(project.id, linkId);
      onToast(isEn ? 'Report link revoked' : 'Đã thu hồi link báo cáo');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi thu hồi');
    }
  };

  const shareUrl = activeLink ? `${window.location.origin}/?report=${activeLink.token}` : '';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Financial Report' : 'Báo cáo tài chính'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Webapp view only (Excel/PDF/JSON exports are disabled in MVP).'
            : 'Chỉ xem trực tiếp trên webapp, không xuất file Excel/PDF/JSON.'}
        </p>
      </div>

      {previewReadOnly && (
        <div className="rounded-xl border border-[var(--sf-border)] bg-[var(--sf-primary-soft)] p-3.5 text-sm text-[var(--sf-primary)] flex items-center gap-2">
          <Eye className="w-4 h-4 shrink-0" />
          <span>
            {isEn
              ? 'Read-only report link mode (requires authenticated project member).'
              : 'Chế độ xem báo cáo chỉ đọc qua link (yêu cầu đăng nhập và là thành viên dự án).'}
          </span>
        </div>
      )}

      {canManageLinks && (
        <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--sf-ink)]">
                {isEn ? 'Read-Only Report Link' : 'Link báo cáo chỉ đọc'}
              </h2>
              <p className="text-xs text-[var(--sf-muted)]">
                {isEn
                  ? 'Only signed-in members of this project can open the link.'
                  : 'Chỉ thành viên đã đăng nhập thuộc dự án mới mở được liên kết.'}
              </p>
            </div>
            {activeLink ? (
              <button
                type="button"
                disabled={isOffline}
                onClick={() => handleRevokeLink(activeLink.id)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-neg)] inline-flex items-center gap-2"
              >
                <ShieldOff className="w-4 h-4" />
                {isEn ? 'Revoke Link' : 'Thu hồi link'}
              </button>
            ) : (
              <button
                type="button"
                disabled={isOffline}
                onClick={handleCreateLink}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold inline-flex items-center gap-2"
              >
                <Link2 className="w-4 h-4" />
                {isEn ? 'Create Link' : 'Tạo link'}
              </button>
            )}
          </div>

          {activeLink && (
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Report link"
                className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] text-xs text-[var(--sf-ink)]"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(shareUrl);
                  onToast(isEn ? 'Link copied' : 'Đã sao chép link báo cáo');
                }}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                {isEn ? 'Copy' : 'Sao chép'}
              </button>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-sm text-[var(--sf-ink)] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={previewReadOnly}
              onChange={(e) => setPreviewReadOnly(e.target.checked)}
              className="w-4 h-4 accent-[var(--sf-primary)]"
            />
            {isEn ? 'Preview as link recipient' : 'Xem thử như người mở link'}
          </label>
        </section>
      )}

      {detail.myRole === 'admin' && !detail.isTreasurer ? (
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-6 text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Financial tables are restricted for Admins without the Treasurer role.'
            : 'Quản trị viên không kiêm Thủ quỹ không xem chi tiết bảng số liệu tài chính.'}
        </div>
      ) : (
        <>
          <div
            className={`grid grid-cols-1 ${
              summary.initialFundMinor > 0 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
            } gap-3`}
          >
            <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
              <div className="text-xs text-[var(--sf-muted)]">
                {isEn ? 'Total expenses' : 'Tổng chi phí'}
              </div>
              <div className="num text-2xl font-bold text-[var(--sf-ink)] mt-1">
                {formatMoney(summary.totalExpenseMinor, project.currency, locale)}
              </div>
            </div>
            {summary.initialFundMinor > 0 && (
              <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
                <div className="text-xs text-[var(--sf-muted)]">
                  {isEn ? 'Initial fund' : 'Quỹ gốc'}
                </div>
                <div className="num text-2xl font-bold text-[var(--sf-ink)] mt-1">
                  {formatMoney(summary.initialFundMinor, project.currency, locale)}
                </div>
              </div>
            )}
            <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
              <div className="text-xs text-[var(--sf-muted)]">
                {isEn ? 'Fund balance' : 'Số dư quỹ'}
              </div>
              <div className="num text-2xl font-bold text-[var(--sf-ink)] mt-1">
                {formatMoney(summary.fundBalanceMinor, project.currency, locale)}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-4">
              <div className="text-xs text-[var(--sf-muted)]">
                {isEn ? 'Settlement progress' : 'Tiến độ quyết toán'}
              </div>
              <div className="num text-2xl font-bold text-[var(--sf-ink)] mt-1">
                {summary.settledNonTreasurerCount}/{summary.totalNonTreasurerCount}
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--sf-border)] text-xs text-[var(--sf-muted)]">
                  <th className="py-3 px-4 font-semibold">{isEn ? 'Member' : 'Thành viên'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isEn ? 'Paid' : 'Đã chi'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isEn ? 'Owed' : 'Phải chịu'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isEn ? 'Fund' : 'Nộp quỹ'}</th>
                  {summary.initialFundMinor > 0 && (
                    <th className="py-3 px-4 font-semibold text-right">
                      {isEn ? 'Initial Fund' : 'Quỹ gốc'}
                    </th>
                  )}
                  <th className="py-3 px-4 font-semibold text-right">
                    {isEn ? 'Final Net' : 'Quyết toán cuối'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sf-border)] text-sm">
                {balances.map((b) => (
                  <tr key={b.userId} className="hover:bg-[var(--sf-surface-subtle)]">
                    <td className="py-3 px-4 font-medium text-[var(--sf-ink)]">
                      {b.displayName}
                      {b.isTreasurer ? (isEn ? ' (Treasurer)' : ' (Thủ quỹ)') : ''}
                    </td>
                    <td className="py-3 px-4 text-right num">
                      {formatMoney(b.paidRaw, project.currency, locale)}
                    </td>
                    <td className="py-3 px-4 text-right num">
                      {formatMoney(b.owedRaw, project.currency, locale)}
                    </td>
                    <td className="py-3 px-4 text-right num">
                      {formatMoney(b.fundContributionMinor, project.currency, locale)}
                    </td>
                    {summary.initialFundMinor > 0 && (
                      <td className="py-3 px-4 text-right num text-[var(--sf-pos)]">
                        {formatSignedMoney(b.initialFundShareRaw, project.currency, locale)}
                      </td>
                    )}
                    <td
                      className={`py-3 px-4 text-right num font-semibold ${
                        b.netFinalMinor >= 0 ? 'text-[var(--sf-pos)]' : 'text-[var(--sf-neg)]'
                      }`}
                    >
                      {formatSignedMoney(b.netFinalMinor, project.currency, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {categoryBreakdown.length > 0 && (
            <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-2">
              <h2 className="text-base font-bold text-[var(--sf-ink)]">
                {isEn ? 'Category Summary' : 'Tổng hợp theo danh mục'}
              </h2>
              <div className="divide-y divide-[var(--sf-border)]">
                {categoryBreakdown.map((c) => (
                  <div key={c.category} className="py-2.5 flex justify-between text-sm">
                    <span className="text-[var(--sf-ink)]">{c.category}</span>
                    <span className="num font-semibold text-[var(--sf-ink)]">
                      {formatMoney(c.amountMinor, project.currency, locale)} · {c.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
