import React from 'react';
import {
  Bell,
  Clock,
  FileText,
  FolderOpen,
  HelpCircle,
  Home,
  List,
  Menu,
  MessageSquare,
  Plus,
  Scale,
  Settings,
  Shield,
  User,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { t } from '../lib/i18n';
import type { Locale, UserProfile } from '../shared/types';
import { PWAInstallButton } from './PWAInstallButton';
import { UserAvatar } from './UserAvatar';

interface AppShellProps {
  user: UserProfile;
  locale: Locale;
  isOffline: boolean;
  screen: string;
  activeProjectName: string | null;
  hasActiveProject: boolean;
  canAddExpense: boolean;
  onNavigate: (screen: string) => void;
  onExitProject: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  locale,
  isOffline,
  screen,
  activeProjectName,
  hasActiveProject,
  canAddExpense,
  onNavigate,
  onExitProject,
  children,
}) => {
  const dict = t(locale);
  const isEn = locale === 'en';

  const primaryProjectNav = [
    { id: 'dash', label: dict.nav.dash, icon: Home },
    { id: 'exp', label: dict.nav.exp, icon: List },
    { id: 'add', label: dict.nav.add, icon: Plus },
    { id: 'fund', label: dict.nav.fund, icon: Wallet },
    { id: 'settle', label: dict.nav.settle, icon: Scale },
  ];

  const secondaryProjectNav = [
    { id: 'my', label: dict.nav.my, icon: User },
    { id: 'mem', label: dict.nav.mem, icon: Users },
    { id: 'rep', label: dict.nav.rep, icon: FileText },
    { id: 'log', label: dict.nav.log, icon: Clock },
    { id: 'cfg', label: dict.nav.cfg, icon: Settings },
    { id: 'hand', label: dict.nav.hand, icon: Scale },
  ];

  const globalNav = [
    { id: 'plist', label: dict.nav.projects, icon: FolderOpen },
    { id: 'notif', label: dict.nav.notif, icon: Bell },
    { id: 'prof', label: dict.nav.prof, icon: User },
    { id: 'help', label: dict.nav.help, icon: HelpCircle },
    { id: 'fb', label: dict.nav.fb, icon: MessageSquare },
    ...(user.isAdmin ? [{ id: 'admin', label: dict.nav.admin, icon: Shield }] : []),
  ];

  const screenLabel = (() => {
    const map: Record<string, string> = {
      plist: dict.nav.projects,
      create: isEn ? 'Create Project' : 'Tạo dự án',
      join: isEn ? 'Join Project' : 'Tham gia dự án',
      dash: dict.nav.dash,
      exp: dict.nav.exp,
      add: dict.nav.add,
      fund: dict.nav.fund,
      settle: dict.nav.settle,
      my: dict.nav.my,
      mem: dict.nav.mem,
      rep: dict.nav.rep,
      log: dict.nav.log,
      cfg: dict.nav.cfg,
      hand: dict.nav.hand,
      notif: dict.nav.notif,
      prof: dict.nav.prof,
      help: dict.nav.help,
      fb: dict.nav.fb,
      admin: dict.nav.admin,
      more: dict.nav.more,
      'report-token': dict.nav.rep,
    };
    return map[screen] ?? 'SplitFun';
  })();

  const inProjectView =
    hasActiveProject &&
    !['plist', 'create', 'join', 'notif', 'prof', 'help', 'fb', 'admin', 'report-token'].includes(
      screen
    );

  return (
    <div className="min-h-screen bg-[var(--sf-bg)] text-[var(--sf-ink)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-[var(--sf-border)] bg-[var(--sf-surface)] sticky top-0 h-screen overflow-y-auto px-4 py-6">
        <button
          type="button"
          onClick={onExitProject}
          className="text-left px-3 pb-5 font-display text-xl font-bold tracking-tight text-[var(--sf-ink)] whitespace-nowrap shrink-0"
        >
          <span className="text-[var(--sf-primary)]">Split</span>
          <span className="text-[var(--sf-fun)]">Fun</span>
        </button>

        {hasActiveProject && (
          <div className="mb-4">
            <div className="px-3 pb-1.5 text-xs font-semibold text-[var(--sf-muted)] truncate">
              {activeProjectName}
            </div>
            <nav aria-label="Điều hướng dự án" className="space-y-0.5">
              {primaryProjectNav.map((item) => {
                const Icon = item.icon;
                const disabled = item.id === 'add' && (!canAddExpense || isOffline);
                const active = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate(item.id)}
                    className={`w-full min-h-[44px] px-3 rounded-xl text-sm font-semibold flex items-center gap-3 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                      active
                        ? 'bg-[var(--sf-primary-soft)] text-[var(--sf-primary)]'
                        : 'text-[var(--sf-muted)] hover:bg-[var(--sf-surface-subtle)] hover:text-[var(--sf-ink)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <div className="my-2 border-t border-[var(--sf-border)]" />

              {secondaryProjectNav.map((item) => {
                const Icon = item.icon;
                const active = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onNavigate(item.id)}
                    className={`w-full min-h-[42px] px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[var(--sf-primary-soft)] text-[var(--sf-primary)] font-semibold'
                        : 'text-[var(--sf-muted)] hover:bg-[var(--sf-surface-subtle)] hover:text-[var(--sf-ink)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        <div className={hasActiveProject ? 'pt-3 border-t border-[var(--sf-border)]' : ''}>
          <nav aria-label="Điều hướng chung" className="space-y-0.5">
            {globalNav.map((item) => {
              const Icon = item.icon;
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full min-h-[42px] px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--sf-primary-soft)] text-[var(--sf-primary)] font-semibold'
                      : 'text-[var(--sf-muted)] hover:bg-[var(--sf-surface-subtle)] hover:text-[var(--sf-ink)]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Breadcrumb on Desktop, Compact title on Mobile (<= 48px) */}
        <header className="sticky top-0 z-30 h-12 lg:h-14 border-b border-[var(--sf-border)] bg-[var(--sf-surface)]/95 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onExitProject}
              className="lg:hidden font-display text-base font-bold text-[var(--sf-ink)] whitespace-nowrap shrink-0"
            >
              <span className="text-[var(--sf-primary)]">Split</span>
              <span className="text-[var(--sf-fun)]">Fun</span>
            </button>

            {activeProjectName && !['create', 'join', 'report-token'].includes(screen) && (
              <div className="sm:hidden flex items-center gap-1.5 min-w-0">
                <span aria-hidden="true" className="text-sm text-[var(--sf-muted)] shrink-0">
                  /
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('dash')}
                  title={activeProjectName}
                  className="text-xs font-semibold text-[var(--sf-ink)] hover:text-[var(--sf-primary)] truncate text-left"
                >
                  {activeProjectName}
                </button>
              </div>
            )}

            {/* Breadcrumbs on Desktop / Tablet (PRD 10.2) */}
            <nav
              aria-label="Breadcrumb"
              className="hidden sm:flex items-center gap-2 text-sm text-[var(--sf-muted)] min-w-0"
            >
              <button
                type="button"
                onClick={() => onNavigate('plist')}
                className="hover:text-[var(--sf-ink)] whitespace-nowrap shrink-0"
              >
                {dict.nav.projects}
              </button>
              {activeProjectName && inProjectView && (
                <>
                  <span aria-hidden="true">/</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('dash')}
                    className="hover:text-[var(--sf-ink)] truncate max-w-[180px]"
                  >
                    {activeProjectName}
                  </button>
                </>
              )}
              {screen !== 'plist' && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-semibold text-[var(--sf-ink)] truncate">
                    {screenLabel}
                  </span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton locale={locale} compact />

            <button
              type="button"
              onClick={() => onNavigate('more')}
              aria-label={dict.nav.more}
              className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl text-[var(--sf-muted)] hover:bg-[var(--sf-surface-subtle)] hover:text-[var(--sf-ink)] inline-flex items-center justify-center"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Bell icon WITHOUT unread counter per PRD 9.1 */}
            <button
              type="button"
              onClick={() => onNavigate('notif')}
              aria-label={dict.nav.notif}
              className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--sf-muted)] hover:bg-[var(--sf-surface-subtle)] hover:text-[var(--sf-ink)] inline-flex items-center justify-center"
            >
              <Bell className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('prof')}
              aria-label={dict.nav.prof}
              className="min-h-[40px] px-2.5 rounded-xl border border-[var(--sf-border)] text-xs font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <UserAvatar
                name={user.displayName}
                avatarUrl={user.avatarUrl}
                sizeClass="w-5 h-5"
                textClass="text-[11px]"
                toneClass="bg-[var(--sf-fun-soft)] text-[var(--sf-fun)]"
              />
              <span className="hidden sm:inline">{user.displayName}</span>
            </button>
          </div>
        </header>

        {/* Offline View-Only Banner */}
        {isOffline && (
          <div
            role="status"
            className="bg-[var(--sf-warn-soft)] border-b border-amber-300 dark:border-amber-700 px-4 lg:px-8 py-2 text-xs sm:text-sm text-[var(--sf-warn)] flex items-center gap-2"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{dict.offlineBanner}</span>
          </div>
        )}

        {/* Content Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 items max, compact h-14 = 56px) */}
      <nav
        aria-label="Điều hướng chính"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 border-t border-[var(--sf-border)] bg-[var(--sf-surface)]/95 backdrop-blur-md grid grid-cols-5 items-center"
      >
        {(hasActiveProject
          ? primaryProjectNav
          : [
              { id: 'plist', label: isEn ? 'Projects' : 'Dự án', icon: FolderOpen },
              { id: 'create', label: isEn ? 'Create' : 'Tạo mới', icon: Plus },
              { id: 'notif', label: isEn ? 'Alerts' : 'Thông báo', icon: Bell },
              { id: 'help', label: isEn ? 'Help' : 'Hướng dẫn', icon: HelpCircle },
              { id: 'prof', label: isEn ? 'Profile' : 'Hồ sơ', icon: User },
            ]
        ).map((item) => {
          const Icon = item.icon;
          const active = screen === item.id;
          const isCenterAdd = hasActiveProject && item.id === 'add';
          const disabled = isCenterAdd && (!canAddExpense || isOffline);
          return (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                active ? 'text-[var(--sf-primary)]' : 'text-[var(--sf-muted)]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[68px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
