import React, { useMemo, useState } from 'react';
import { FolderOpen, Plus, QrCode, Search, Users } from 'lucide-react';
import { QrScannerModal } from '../components/QrScannerModal';
import { formatMoney } from '../lib/format';
import type { Locale, ProjectCardDTO, ProjectStatus } from '../shared/types';

interface ProjectsPageProps {
  projects: ProjectCardDTO[];
  loading: boolean;
  locale: Locale;
  isOffline: boolean;
  onOpenProject: (projectId: string) => void;
  onCreateProject: () => void;
  onJoinByToken: (token: string) => void;
}

export const ProjectsPage: React.FC<ProjectsPageProps> = ({
  projects,
  loading,
  locale,
  isOffline,
  onOpenProject,
  onCreateProject,
  onJoinByToken,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'created' | 'name'>('recent');
  const [visibleCount, setVisibleCount] = useState(12);
  const [showQrScanner, setShowQrScanner] = useState(false);

  const isEn = locale === 'en';

  const filtered = useMemo(() => {
    const list = projects.filter((item) => {
      const matchName = item.project.name.toLowerCase().includes(query.toLowerCase());
      const matchStatus = statusFilter === 'all' || item.project.status === statusFilter;
      return matchName && matchStatus;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.project.name.localeCompare(b.project.name, 'vi');
      if (sortBy === 'created') return b.project.createdAt.localeCompare(a.project.createdAt);
      return b.project.updatedAt.localeCompare(a.project.updatedAt);
    });
  }, [projects, query, statusFilter, sortBy]);

  const statusLabel = (st: ProjectStatus) => {
    if (st === 'preparing') return isEn ? 'Preparing' : 'Chuẩn bị';
    if (st === 'active') return isEn ? 'Active' : 'Đang hoạt động';
    return isEn ? 'Ended' : 'Đã kết thúc';
  };

  const roleLabel = (item: ProjectCardDTO) => {
    const parts: string[] = [];
    if (item.myRole === 'owner') parts.push(isEn ? 'Owner' : 'Chủ dự án');
    else if (item.myRole === 'admin') parts.push(isEn ? 'Admin' : 'Quản trị viên');
    else parts.push(isEn ? 'Member' : 'Thành viên');
    if (item.isTreasurer) parts.push(isEn ? 'Treasurer' : 'Thủ quỹ');
    return parts.join(' · ');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {isEn ? 'Your Projects' : 'Dự án của bạn'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn
              ? 'Each trip or event runs as an independent financial workspace.'
              : 'Mỗi chuyến đi hoặc sự kiện là một không gian tài chính độc lập.'}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={isOffline}
            onClick={() => setShowQrScanner(true)}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <QrCode className="w-4 h-4" />
            {isEn ? 'Scan QR' : 'Quét QR'}
          </button>
          <button
            type="button"
            disabled={isOffline}
            onClick={onCreateProject}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {isEn ? 'Create project' : 'Tạo dự án'}
          </button>
        </div>
      </div>

      {showQrScanner && (
        <QrScannerModal
          locale={locale}
          onClose={() => setShowQrScanner(false)}
          onDetected={(token) => {
            setShowQrScanner(false);
            onJoinByToken(token);
          }}
        />
      )}

      {/* Search, Status Filter, Sort */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[var(--sf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={isEn ? 'Search projects' : 'Tìm theo tên dự án'}
            placeholder={isEn ? 'Search by project name...' : 'Tìm theo tên dự án...'}
            className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] text-sm"
          />
        </div>

        <div
          role="group"
          aria-label={isEn ? 'Filter by status' : 'Lọc theo trạng thái'}
          className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1 overflow-x-auto max-w-full"
        >
          {(['all', 'preparing', 'active', 'ended'] as const).map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={statusFilter === st}
              onClick={() => setStatusFilter(st)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                statusFilter === st
                  ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                  : 'text-[var(--sf-muted)] hover:text-[var(--sf-ink)]'
              }`}
            >
              {st === 'all' ? (isEn ? 'All' : 'Tất cả') : statusLabel(st)}
            </button>
          ))}
        </div>

        <select
          aria-label={isEn ? 'Sort projects' : 'Sắp xếp'}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'recent' | 'created' | 'name')}
          className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
        >
          <option value="recent">{isEn ? 'Recent activity' : 'Hoạt động gần đây'}</option>
          <option value="created">{isEn ? 'Created date' : 'Ngày tạo'}</option>
          <option value="name">{isEn ? 'Project name' : 'Tên dự án'}</option>
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-10 text-center space-y-3">
          <FolderOpen className="w-8 h-8 text-[var(--sf-muted)] mx-auto" />
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn ? 'No matching projects found.' : 'Chưa có dự án phù hợp.'}
          </p>
          {!isOffline && (
            <button
              type="button"
              onClick={onCreateProject}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {isEn ? 'Create your first project' : 'Tạo dự án đầu tiên'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.slice(0, visibleCount).map((item) => {
              const p = item.project;
              const isDeleting = Boolean(p.deleteRequestedAt);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProject(p.id)}
                  className="text-left rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 hover:border-[var(--sf-primary)] transition-colors flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-lg font-semibold text-[var(--sf-ink)] leading-snug">
                        {p.name}
                      </h2>
                      <span
                        className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                          isDeleting
                            ? 'text-[var(--sf-neg)]'
                            : p.status === 'active'
                            ? 'text-[var(--sf-pos)]'
                            : 'text-[var(--sf-muted)]'
                        }`}
                      >
                        {isDeleting
                          ? isEn
                            ? 'Pending delete'
                            : 'Chờ xóa (7 ngày)'
                          : statusLabel(p.status)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--sf-muted)]">
                      {roleLabel(item)} · {p.currency}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--sf-border)] text-sm">
                    <span className="text-[var(--sf-muted)] inline-flex items-center gap-1.5">
                      <Users className="w-4 h-4" />
                      {item.memberCount} {isEn ? 'members' : 'thành viên'}
                    </span>
                    <span className="num font-semibold text-[var(--sf-ink)]">
                      {item.myRole === 'admin' && !item.isTreasurer
                        ? '—'
                        : formatMoney(item.totalExpenseMinor, p.currency, locale)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {visibleCount < filtered.length && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 12)}
                className="min-h-[44px] px-5 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)]"
              >
                {isEn ? 'Load more projects' : 'Tải thêm dự án'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
