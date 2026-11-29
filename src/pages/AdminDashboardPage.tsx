import React, { useEffect, useState } from 'react';
import { Search, Shield } from 'lucide-react';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { FeedbackItem, FeedbackType, Locale, ProjectStatus } from '../shared/types';

interface AdminDashboardPageProps {
  isAdmin: boolean;
  locale: Locale;
  onToast: (msg: string) => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  isAdmin,
  locale,
  onToast,
}) => {
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [projects, setProjects] = useState<
    Array<{
      id: string;
      name: string;
      status: ProjectStatus;
      ownerName: string;
      treasurerName: string;
      ownerId: string;
      treasurerId: string;
      activeMembers: Array<{ userId: string; displayName: string; role: string }>;
    }>
  >([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | FeedbackType>('all');
  const [selectedFb, setSelectedFb] = useState<FeedbackItem | null>(null);

  // R-2.5 Role reassignment form
  const [reassignProjId, setReassignProjId] = useState('');
  const [newOwnerId, setNewOwnerId] = useState('');
  const [newTreasurerId, setNewTreasurerId] = useState('');
  const [reason, setReason] = useState('');

  const isEn = locale === 'en';

  const load = async () => {
    try {
      const res = await api.getAdminOverview();
      setFeedbacks(res.feedbacks);
      setProjects(res.projects);
      if (res.projects[0] && !reassignProjId) {
        setReassignProjId(res.projects[0].id);
        setNewOwnerId(res.projects[0].ownerId);
        setNewTreasurerId(res.projects[0].treasurerId);
      }
    } catch {
      // restricted
    }
  };

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--sf-ink)]">Admin Dashboard</h1>
        <p className="text-sm text-[var(--sf-muted)] mt-2">
          {isEn
            ? 'Restricted to application owner / system administrator.'
            : 'Chỉ chủ sở hữu / quản trị viên hệ thống webapp mới được truy cập.'}
        </p>
      </div>
    );
  }

  const filtered = feedbacks.filter((fb) => {
    const matchQ =
      fb.code.toLowerCase().includes(query.toLowerCase()) ||
      fb.userEmail.toLowerCase().includes(query.toLowerCase());
    const matchType = typeFilter === 'all' || fb.type === typeFilter;
    return matchQ && matchType;
  });

  const typeLabel = (t: FeedbackType) =>
    t === 'suggestion'
      ? isEn
        ? 'Suggestion'
        : 'Góp ý'
      : t === 'bug'
      ? isEn
        ? 'Bug'
        : 'Báo lỗi'
      : isEn
      ? 'Other'
      : 'Khác';

  const selectedProj = projects.find((p) => p.id === reassignProjId);

  const handleReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignProjId || !reason.trim()) {
      onToast(isEn ? 'Enter reason for intervention' : 'Nhập lý do can thiệp quản trị');
      return;
    }
    try {
      await api.adminReassignRoles({
        projectId: reassignProjId,
        newOwnerId,
        newTreasurerId,
        reason: reason.trim(),
      });
      setReason('');
      onToast(
        isEn
          ? 'Roles reassigned; fund flagged for reconciliation'
          : 'Đã cập nhật vai trò; quỹ được đánh dấu chờ đối chiếu'
      );
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi can thiệp');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">Admin Dashboard</h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn
              ? 'Feedback inbox & emergency role recovery (R-2.5)'
              : 'Quản trị phản hồi người dùng & xử lý bàn giao khẩn cấp (R-2.5)'}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sf-primary)]">
          <Shield className="w-4 h-4" />
          System Admin
        </span>
      </div>

      {/* Feedback Management */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[var(--sf-ink)]">
          {isEn ? 'User Feedback' : 'Danh sách phản hồi'}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[var(--sf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isEn ? 'Search by code or email...' : 'Tìm theo mã (FB-...) hoặc email...'}
              className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm"
            />
          </div>
          <div className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1">
            {(
              [
                ['all', isEn ? 'All' : 'Tất cả'],
                ['suggestion', isEn ? 'Suggestion' : 'Góp ý'],
                ['bug', isEn ? 'Bug' : 'Báo lỗi'],
                ['other', isEn ? 'Other' : 'Khác'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={typeFilter === k}
                onClick={() => setTypeFilter(k)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                  typeFilter === k
                    ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                    : 'text-[var(--sf-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--sf-border)] text-xs text-[var(--sf-muted)]">
                <th className="py-3 px-4 font-semibold">{isEn ? 'Code' : 'Mã'}</th>
                <th className="py-3 px-4 font-semibold">{isEn ? 'Type' : 'Loại'}</th>
                <th className="py-3 px-4 font-semibold">Email</th>
                <th className="py-3 px-4 font-semibold">{isEn ? 'Date' : 'Ngày gửi'}</th>
                <th className="py-3 px-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sf-border)] text-sm">
              {filtered.map((fb) => (
                <tr key={fb.id} className="hover:bg-[var(--sf-surface-subtle)]">
                  <td className="py-3 px-4 num font-semibold">{fb.code}</td>
                  <td className="py-3 px-4">{typeLabel(fb.type)}</td>
                  <td className="py-3 px-4 text-[var(--sf-muted)]">{fb.userEmail}</td>
                  <td className="py-3 px-4 text-[var(--sf-muted)]">
                    {formatDateTime(fb.createdAt, locale)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedFb(fb)}
                      className="min-h-[38px] px-3 rounded-lg border border-[var(--sf-border)] text-xs font-semibold"
                    >
                      {isEn ? 'View' : 'Xem'}
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[var(--sf-muted)]">
                    {isEn ? 'No feedback found.' : 'Không có phản hồi phù hợp.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* R-2.5 Emergency Role Reassignment */}
      <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--sf-ink)]">
            {isEn
              ? 'Emergency Role Reassignment (R-2.5)'
              : 'Can thiệp khôi phục vai trò Chủ dự án / Thủ quỹ (R-2.5)'}
          </h2>
          <p className="text-xs text-[var(--sf-muted)] mt-0.5">
            {isEn
              ? 'Used only when the current Owner/Treasurer is unresponsive after verification by at least two active members.'
              : 'Chỉ dùng khi Chủ dự án hoặc Thủ quỹ mất liên lạc sau khi đã xác minh với ít nhất 2 thành viên hoạt động. Thao tác sẽ đánh dấu quỹ cần đối chiếu.'}
          </p>
        </div>

        <form onSubmit={handleReassign} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="adm-proj" className="block text-xs font-semibold mb-1">
              {isEn ? 'Project' : 'Dự án'}
            </label>
            <select
              id="adm-proj"
              value={reassignProjId}
              onChange={(e) => {
                setReassignProjId(e.target.value);
                const p = projects.find((x) => x.id === e.target.value);
                if (p) {
                  setNewOwnerId(p.ownerId);
                  setNewTreasurerId(p.treasurerId);
                }
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="adm-reason" className="block text-xs font-semibold mb-1">
              {isEn ? 'Audit reason (e.g. FB-1042)' : 'Lý do & mã xác minh (VD: FB-1042)'}
            </label>
            <input
              id="adm-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="FB-1042 · xác minh qua 2 thành viên"
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm"
            />
          </div>

          {selectedProj && (
            <>
              <div>
                <label htmlFor="adm-owner" className="block text-xs font-semibold mb-1">
                  {isEn ? 'New Owner' : 'Chủ dự án mới'}
                </label>
                <select
                  id="adm-owner"
                  value={newOwnerId}
                  onChange={(e) => setNewOwnerId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm"
                >
                  {selectedProj.activeMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="adm-tr" className="block text-xs font-semibold mb-1">
                  {isEn ? 'New Treasurer' : 'Thủ quỹ mới'}
                </label>
                <select
                  id="adm-tr"
                  value={newTreasurerId}
                  onChange={(e) => setNewTreasurerId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm"
                >
                  {selectedProj.activeMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="sm:col-span-2">
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
            >
              {isEn ? 'Execute Reassignment' : 'Thực hiện can thiệp vai trò'}
            </button>
          </div>
        </form>
      </section>

      {selectedFb && (
        <Modal title={selectedFb.code} onClose={() => setSelectedFb(null)}>
          <div className="space-y-3">
            <div className="text-xs text-[var(--sf-muted)]">
              {typeLabel(selectedFb.type)} · {selectedFb.userEmail} ·{' '}
              {formatDateTime(selectedFb.createdAt, locale)}
            </div>
            <p className="text-sm text-[var(--sf-ink)] whitespace-pre-wrap">{selectedFb.body}</p>
            {selectedFb.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {selectedFb.attachments.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Đính kèm ${i + 1}`}
                    className="w-24 h-24 object-cover rounded-xl border border-[var(--sf-border)]"
                  />
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
