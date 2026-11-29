import React, { useState } from 'react';
import { Clock } from 'lucide-react';
import { formatDateTime } from '../lib/format';
import type { ActivityLog, Locale, ProjectDetailDTO } from '../shared/types';

export const ActivityLogPage: React.FC<{ detail: ProjectDetailDTO; locale: Locale }> = ({
  detail,
  locale,
}) => {
  const [filter, setFilter] = useState<'all' | ActivityLog['kind']>('all');
  const isEn = locale === 'en';
  const canView = detail.myRole === 'owner' || detail.isTreasurer;

  if (!canView) {
    return (
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--sf-ink)]">Activity Log</h1>
        <p className="text-sm text-[var(--sf-muted)] mt-2">
          {isEn
            ? 'Only the Project Owner and Treasurer can inspect Activity Logs.'
            : 'Chỉ Chủ dự án và Thủ quỹ mới xem được Activity Log.'}
        </p>
      </div>
    );
  }

  const kindLabel = (k: ActivityLog['kind']) => {
    const map: Record<ActivityLog['kind'], { vi: string; en: string }> = {
      expense: { vi: 'Khoản chi', en: 'Expense' },
      fund: { vi: 'Quỹ', en: 'Fund' },
      member: { vi: 'Thành viên', en: 'Member' },
      role: { vi: 'Phân quyền', en: 'Role' },
      settlement: { vi: 'Quyết toán', en: 'Settlement' },
      settings: { vi: 'Cài đặt', en: 'Settings' },
      handover: { vi: 'Bàn giao', en: 'Handover' },
      admin: { vi: 'Quản trị', en: 'Admin' },
    };
    return map[k][isEn ? 'en' : 'vi'];
  };

  const filtered = detail.activityLogs.filter((l) => filter === 'all' || l.kind === filter);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">Activity Log</h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Retained for 3 months. Views and searches are not logged.'
            : 'Lưu trữ 3 tháng. Không ghi nhận lượt xem hay tìm kiếm.'}
        </p>
      </div>

      <div
        role="group"
        aria-label={isEn ? 'Filter activity' : 'Lọc nhật ký'}
        className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1 overflow-x-auto max-w-full"
      >
        {(
          ['all', 'expense', 'fund', 'member', 'role', 'settlement', 'handover', 'settings'] as const
        ).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
              filter === k
                ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                : 'text-[var(--sf-muted)] hover:text-[var(--sf-ink)]'
            }`}
          >
            {k === 'all' ? (isEn ? 'All' : 'Tất cả') : kindLabel(k)}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] divide-y divide-[var(--sf-border)]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Clock className="w-6 h-6 text-[var(--sf-muted)] mx-auto" />
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn ? 'No activity logs found.' : 'Chưa có nhật ký hoạt động phù hợp.'}
            </p>
          </div>
        ) : (
          filtered.map((log) => (
            <div key={log.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--sf-ink)]">
                  {log.actorName} · {log.action}
                </div>
                <div className="text-xs text-[var(--sf-muted)] truncate">
                  {log.objectLabel} · {formatDateTime(log.createdAt, locale)}
                </div>
              </div>
              <span className="text-xs font-medium text-[var(--sf-muted)] shrink-0">
                {kindLabel(log.kind)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
