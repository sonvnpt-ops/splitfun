import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { useEdgeSwipeBack } from './hooks/useEdgeSwipeBack';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { api, getSessionToken, setSessionToken } from './lib/api';
import {
  clearAllOfflineCache,
  readOfflineCache,
  writeOfflineCache,
} from './lib/offlineCache';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { CreateProjectPage } from './pages/CreateProjectPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpenseFormPage } from './pages/ExpenseFormPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { FundPage } from './pages/FundPage';
import { HandoverPage } from './pages/HandoverPage';
import { HelpCenterPage } from './pages/HelpCenterPage';
import { JoinProjectPage } from './pages/JoinProjectPage';
import { MembersPage } from './pages/MembersPage';
import { MorePage } from './pages/MorePage';
import { MyFinancePage } from './pages/MyFinancePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProjectSettingsPage } from './pages/ProjectSettingsPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettlementPage } from './pages/SettlementPage';
import type {
  Expense,
  Locale,
  NotificationItem,
  ProjectCardDTO,
  ProjectDetailDTO,
  ThemeMode,
  UserProfile,
} from './shared/types';

export default function App() {
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;

  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [locale, setLocale] = useState<Locale>('vi');
  const [theme, setTheme] = useState<ThemeMode>('system');

  const [screen, setScreen] = useState<string>('plist');
  const [projects, setProjects] = useState<ProjectCardDTO[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectDetail, setProjectDetail] = useState<ProjectDetailDTO | null>(null);
  const [selectedExpenseId, setSelectedExpenseId] = useState<string | null>(null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [cloningExpense, setCloningExpense] = useState<Expense | null>(null);

  const [joinToken, setJoinToken] = useState<string | null>(null);
  const [reportToken, setReportToken] = useState<string | null>(null);
  const [tokenReportDetail, setTokenReportDetail] = useState<ProjectDetailDTO | null>(null);
  const [tokenReportError, setTokenReportError] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const intendedDeepLinkRef = useRef<{ type: 'join' | 'report'; token: string } | null>(null);
  const navHistoryRef = useRef<Array<{ screen: string; projectId: string | null }>>([]);
  const historyEpochRef = useRef<number>(1);
  const historySeqRef = useRef<number>(0);
  const activeProjectIdRef = useRef<string | null>(null);
  activeProjectIdRef.current = activeProjectId;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3000);
  }, []);

  // Apply theme class cleanly (Tailwind v4 @custom-variant dark)
  useEffect(() => {
    const apply = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldDark = theme === 'dark' || (theme === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', shouldDark);
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);

  // Check URL deep links (?join=... or ?report=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const jTok = params.get('join');
    const rTok = params.get('report');
    if (jTok) {
      intendedDeepLinkRef.current = { type: 'join', token: jTok };
      setJoinToken(jTok);
    } else if (rTok) {
      intendedDeepLinkRef.current = { type: 'report', token: rTok };
      setReportToken(rTok);
    }
  }, []);

  // Load initial auth session (or offline cached user)
  useEffect(() => {
    const token = getSessionToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    if (!navigator.onLine) {
      const cachedUser = readOfflineCache<UserProfile>('user');
      if (cachedUser) {
        setUser(cachedUser);
        setLocale(cachedUser.locale);
        setTheme(cachedUser.theme);
      }
      setAuthChecked(true);
      return;
    }

    api
      .me()
      .then((res) => {
        setUser(res.user);
        setLocale(res.user.locale);
        setTheme(res.user.theme);
        writeOfflineCache('user', res.user);
      })
      .catch(() => {
        setSessionToken(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const loadProjects = useCallback(async () => {
    if (!user) return;
    if (!navigator.onLine) {
      const cached = readOfflineCache<ProjectCardDTO[]>('projects');
      if (cached) setProjects(cached);
      return;
    }
    setLoadingProjects(true);
    try {
      const res = await api.listProjects();
      setProjects(res.projects);
      writeOfflineCache('projects', res.projects);
    } catch {
      const cached = readOfflineCache<ProjectCardDTO[]>('projects');
      if (cached) setProjects(cached);
    } finally {
      setLoadingProjects(false);
    }
  }, [user]);

  const loadProjectDetail = useCallback(
    async (pid: string) => {
      if (!user) return;
      if (!navigator.onLine) {
        const cached = readOfflineCache<ProjectDetailDTO>(`project_${pid}`);
        if (cached) setProjectDetail(cached);
        return;
      }
      try {
        const res = await api.getProjectDetail(pid);
        setProjectDetail(res);
        writeOfflineCache(`project_${pid}`, res);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Không tải được dữ liệu dự án');
      }
    },
    [user, showToast]
  );

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    if (!navigator.onLine) {
      const cached = readOfflineCache<NotificationItem[]>('notifications');
      if (cached) setNotifications(cached);
      return;
    }
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      writeOfflineCache('notifications', res.notifications);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    loadProjects();
    loadNotifications();

    if (intendedDeepLinkRef.current) {
      const dl = intendedDeepLinkRef.current;
      intendedDeepLinkRef.current = null;
      if (dl.type === 'join') {
        setJoinToken(dl.token);
        setScreen('join');
      } else {
        setReportToken(dl.token);
        setScreen('report-token');
      }
    }
  }, [user, loadProjects, loadNotifications]);

  useEffect(() => {
    if (activeProjectId && user) {
      loadProjectDetail(activeProjectId);
    }
  }, [activeProjectId, user, loadProjectDetail]);

  // Read-only report link loader
  useEffect(() => {
    if (screen === 'report-token' && reportToken && user) {
      setTokenReportError(null);
      api
        .getReportByToken(reportToken)
        .then(setTokenReportDetail)
        .catch((err) => {
          setTokenReportDetail(null);
          setTokenReportError(err instanceof Error ? err.message : 'Link báo cáo không hợp lệ');
        });
    }
  }, [screen, reportToken, user]);

  // Real-time SSE listener via Authorization header with 400ms debounce & serverless poll fallback
  useEffect(() => {
    if (!user || isOffline) return;
    const token = getSessionToken();
    if (!token) return;

    let closed = false;
    let debounceTimer: number | null = null;
    let pollTimer: number | null = null;
    let retryTimer: number | null = null;
    let activeController: AbortController | null = null;

    const triggerRefresh = () => {
      if (closed) return;
      loadProjects();
      loadNotifications();
      if (activeProjectId) {
        loadProjectDetail(activeProjectId);
      }
    };

    const startPolling = () => {
      if (pollTimer !== null || closed) return;
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          triggerRefresh();
        }
      }, 15_000);
    };

    const handleEventData = (rawData: string) => {
      try {
        const msg = JSON.parse(rawData) as {
          projectId?: string;
          scope?: string;
          actorId?: string;
          mode?: string;
        };
        if (msg.scope === 'connected') {
          if (msg.mode === 'poll') {
            activeController?.abort();
            startPolling();
            return true;
          }
          return false;
        }
        if (msg.actorId === user.id) return false;
        if (debounceTimer) window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => {
          loadProjects();
          loadNotifications();
          if (activeProjectId && (!msg.projectId || msg.projectId === activeProjectId)) {
            loadProjectDetail(activeProjectId);
          }
        }, 400);
      } catch {
        // ignore malformed event payload
      }
      return false;
    };

    const connectStream = async () => {
      if (closed) return;
      const controller = new AbortController();
      activeController = controller;
      try {
        const res = await fetch('/api/events', {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          if (res.status !== 401 && !closed) {
            startPolling();
          }
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let switchedToPoll = false;

        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            const dataLines = lines
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim());
            if (!dataLines.length) continue;
            if (handleEventData(dataLines.join('\n'))) {
              switchedToPoll = true;
              break;
            }
          }
          if (switchedToPoll) break;
        }

        if (!closed && !switchedToPoll && pollTimer === null) {
          retryTimer = window.setTimeout(connectStream, 5_000);
        }
      } catch {
        if (!closed && !controller.signal.aborted && pollTimer === null) {
          retryTimer = window.setTimeout(connectStream, 5_000);
        }
      }
    };

    void connectStream();

    return () => {
      closed = true;
      if (debounceTimer) window.clearTimeout(debounceTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      activeController?.abort();
    };
  }, [user, isOffline, activeProjectId, loadProjects, loadProjectDetail, loadNotifications]);

  // Sync back online
  useEffect(() => {
    if (isOnline && user) {
      loadProjects();
      loadNotifications();
      if (activeProjectId) loadProjectDetail(activeProjectId);
    }
  }, [isOnline, user, activeProjectId, loadProjects, loadNotifications, loadProjectDetail]);

  const handleAuthenticated = (token: string, u: UserProfile) => {
    setSessionToken(token);
    setUser(u);
    setLocale(u.locale);
    setTheme(u.theme);
    writeOfflineCache('user', u);
    setScreen('plist');
  };

  const handleLogout = async () => {
    try {
      if (isOnline) await api.logout();
    } catch {
      // ignore
    }
    setSessionToken(null);
    clearAllOfflineCache();
    setUser(null);
    setActiveProjectId(null);
    setProjectDetail(null);
    setProjects([]);
    setScreen('plist');
  };

  const handleLogoutAll = async () => {
    try {
      await api.logoutAll();
    } catch {
      // ignore
    }
    showToast(locale === 'en' ? 'Signed out from all devices' : 'Đã đăng xuất khỏi mọi thiết bị');
    handleLogout();
  };

  const handleLocaleChange = async (next: Locale) => {
    setLocale(next);
    if (user && isOnline) {
      try {
        const res = await api.updateProfile({ locale: next });
        setUser(res.user);
        writeOfflineCache('user', res.user);
      } catch {
        // ignore
      }
    }
  };

  const handleThemeChange = async (next: ThemeMode) => {
    setTheme(next);
    if (user && isOnline) {
      try {
        const res = await api.updateProfile({ theme: next });
        setUser(res.user);
        writeOfflineCache('user', res.user);
      } catch {
        // ignore
      }
    }
  };

  const pushHistory = useCallback(
    (
      currScreen: string,
      currProjectId: string | null,
      nextScreen: string,
      nextProjectId: string | null,
      nextSelectedExpenseId: string | null = null
    ) => {
      const stack = navHistoryRef.current;
      const last = stack[stack.length - 1];
      if (!last || last.screen !== currScreen || last.projectId !== currProjectId) {
        stack.push({ screen: currScreen, projectId: currProjectId });
        if (stack.length > 30) stack.shift();
      }
      try {
        const nextSeq = historySeqRef.current + 1;
        historySeqRef.current = nextSeq;
        window.history.pushState(
          {
            sfApp: true,
            sfEpoch: historyEpochRef.current,
            sfSeq: nextSeq,
            screen: nextScreen,
            projectId: nextProjectId,
            selectedExpenseId: nextSelectedExpenseId,
          },
          ''
        );
      } catch {
        // ignore history push errors in restricted contexts
      }
    },
    []
  );

  // Initialize root browser history state once authenticated and handle Android system Back / popstate
  useEffect(() => {
    if (!user) return;
    try {
      const cur = window.history.state as { sfApp?: boolean } | null;
      if (!cur?.sfApp) {
        window.history.replaceState(
          {
            sfApp: true,
            sfEpoch: historyEpochRef.current,
            sfSeq: 0,
            screen,
            projectId: activeProjectId,
            selectedExpenseId,
          },
          ''
        );
      }
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    const handlePopState = (ev: PopStateEvent) => {
      const st = ev.state as {
        sfApp?: boolean;
        sfEpoch?: number;
        sfSeq?: number;
        screen?: string;
        projectId?: string | null;
        selectedExpenseId?: string | null;
      } | null;

      if (!st?.sfApp) return;

      if (st.sfEpoch !== historyEpochRef.current) {
        if ((st.sfEpoch ?? 0) < historyEpochRef.current) {
          setActiveProjectId(null);
          setProjectDetail(null);
          setSelectedExpenseId(null);
          setEditingExpense(null);
          setCloningExpense(null);
          setScreen('plist');
          window.scrollTo(0, 0);
        }
        return;
      }

      historySeqRef.current = st.sfSeq ?? 0;
      setEditingExpense(null);
      setCloningExpense(null);
      setSelectedExpenseId(st.selectedExpenseId ?? null);
      if ((st.projectId ?? null) !== activeProjectIdRef.current) {
        setActiveProjectId(st.projectId ?? null);
        if (!st.projectId) setProjectDetail(null);
      }
      setScreen(st.screen || 'plist');
      if (navHistoryRef.current.length > 0) {
        navHistoryRef.current.pop();
      }
      window.scrollTo(0, 0);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const exitProject = useCallback(() => {
    navHistoryRef.current = [];
    historyEpochRef.current += 1;
    historySeqRef.current = 0;
    try {
      window.history.replaceState(
        {
          sfApp: true,
          sfEpoch: historyEpochRef.current,
          sfSeq: 0,
          screen: 'plist',
          projectId: null,
          selectedExpenseId: null,
        },
        ''
      );
    } catch {
      // ignore
    }
    setActiveProjectId(null);
    setProjectDetail(null);
    setSelectedExpenseId(null);
    setEditingExpense(null);
    setCloningExpense(null);
    setScreen('plist');
    window.scrollTo(0, 0);
  }, []);

  const navigate = (nextScreen: string) => {
    if (nextScreen === 'join-demo') {
      pushHistory(screen, activeProjectId, 'join', activeProjectId, null);
      setJoinToken('phuquoc-2027-invite');
      setScreen('join');
      window.scrollTo(0, 0);
      return;
    }
    if (nextScreen !== screen) {
      pushHistory(screen, activeProjectId, nextScreen, activeProjectId, null);
    }
    if (nextScreen === 'add') {
      setEditingExpense(null);
      setCloningExpense(null);
    }
    if (nextScreen !== 'exp') {
      setSelectedExpenseId(null);
    }
    setScreen(nextScreen);
    window.scrollTo(0, 0);
  };

  const openProject = (pid: string) => {
    pushHistory(screen, activeProjectId, 'dash', pid, null);
    setActiveProjectId(pid);
    setSelectedExpenseId(null);
    setEditingExpense(null);
    setCloningExpense(null);
    setScreen('dash');
    window.scrollTo(0, 0);
  };

  const performInMemoryBack = useCallback(() => {
    if (screen === 'exp' && selectedExpenseId) {
      setSelectedExpenseId(null);
      window.scrollTo(0, 0);
      return;
    }

    const stack = navHistoryRef.current;
    while (stack.length > 0) {
      const prev = stack.pop()!;
      if (prev.screen === screen && prev.projectId === activeProjectId) {
        continue;
      }
      if (prev.screen === 'plist' && prev.projectId === null) {
        exitProject();
        return;
      }
      setSelectedExpenseId(null);
      setEditingExpense(null);
      setCloningExpense(null);
      if (prev.projectId !== activeProjectId) {
        setActiveProjectId(prev.projectId);
        if (!prev.projectId) setProjectDetail(null);
      }
      setScreen(prev.screen);
      window.scrollTo(0, 0);
      return;
    }

    if (selectedExpenseId) {
      setSelectedExpenseId(null);
      window.scrollTo(0, 0);
      return;
    }
    if (screen === 'add') {
      setEditingExpense(null);
      setCloningExpense(null);
      setScreen(editingExpense ? 'exp' : 'dash');
      window.scrollTo(0, 0);
      return;
    }
    if (activeProjectId && screen !== 'dash') {
      setScreen('dash');
      window.scrollTo(0, 0);
      return;
    }
    if (screen !== 'plist') {
      exitProject();
    }
  }, [screen, selectedExpenseId, activeProjectId, editingExpense, exitProject]);

  const goBack = useCallback(() => {
    try {
      const st = window.history.state as {
        sfApp?: boolean;
        sfEpoch?: number;
        sfSeq?: number;
      } | null;
      if (st?.sfApp && st.sfEpoch === historyEpochRef.current && (st.sfSeq ?? 0) > 0) {
        window.history.back();
        return;
      }
    } catch {
      // ignore
    }
    performInMemoryBack();
  }, [performInMemoryBack]);

  const canGoBack = Boolean(user && (selectedExpenseId !== null || screen !== 'plist'));
  const swipeVisual = useEdgeSwipeBack(canGoBack, goBack);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[var(--sf-bg)] flex items-center justify-center text-sm text-[var(--sf-muted)]">
        SplitFun...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthPage
        locale={locale}
        onLocaleChange={setLocale}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const canAddExpense = Boolean(
    projectDetail &&
      projectDetail.myStatus === 'active' &&
      projectDetail.project.status !== 'ended'
  );

  const renderScreen = () => {
    if (screen === 'plist') {
      return (
        <ProjectsPage
          projects={projects}
          loading={loadingProjects}
          locale={locale}
          isOffline={isOffline}
          onOpenProject={openProject}
          onCreateProject={() => navigate('create')}
          onJoinByToken={(tok) => {
            setJoinToken(tok);
            navigate('join');
          }}
        />
      );
    }

    if (screen === 'create') {
      return (
        <CreateProjectPage
          existingProjects={projects}
          locale={locale}
          onCancel={() => navigate(activeProjectId ? 'dash' : 'plist')}
          onCreated={(pid) => {
            loadProjects();
            openProject(pid);
          }}
          onToast={showToast}
        />
      );
    }

    if (screen === 'join' && joinToken) {
      return (
        <JoinProjectPage
          token={joinToken}
          locale={locale}
          onBack={() => navigate('plist')}
          onOpenProject={(pid) => {
            loadProjects();
            openProject(pid);
          }}
          onToast={showToast}
        />
      );
    }

    if (screen === 'report-token') {
      if (tokenReportError) {
        return (
          <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-[var(--sf-neg)]">{tokenReportError}</p>
            <button
              type="button"
              onClick={() => navigate('plist')}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
            >
              {locale === 'en' ? 'Back to Projects' : 'Về danh sách dự án'}
            </button>
          </div>
        );
      }
      if (!tokenReportDetail) {
        return (
          <div className="p-8 text-center text-sm text-[var(--sf-muted)]">
            {locale === 'en' ? 'Loading shared report...' : 'Đang tải báo cáo chỉ đọc...'}
          </div>
        );
      }
      return (
        <ReportsPage
          detail={tokenReportDetail}
          locale={locale}
          isOffline={isOffline}
          readOnlyTokenMode
          onRefresh={() => {}}
          onToast={showToast}
        />
      );
    }

    if (screen === 'notif') {
      return (
        <NotificationsPage
          notifications={notifications}
          locale={locale}
          onOpenNotification={(n) => {
            if (n.projectId) {
              setActiveProjectId(n.projectId);
              const mapTarget: Record<string, string> = {
                expenses: 'exp',
                settlement: 'settle',
                members: 'mem',
                fund: 'fund',
                handover: 'hand',
                dash: 'dash',
              };
              navigate(mapTarget[n.targetScreen ?? 'dash'] ?? 'dash');
            }
          }}
        />
      );
    }

    if (screen === 'prof') {
      return (
        <ProfilePage
          user={user}
          locale={locale}
          theme={theme}
          isOffline={isOffline}
          onUserUpdated={(u) => {
            setUser(u);
            writeOfflineCache('user', u);
          }}
          onLocaleChange={handleLocaleChange}
          onThemeChange={handleThemeChange}
          onLogout={handleLogout}
          onLogoutAll={handleLogoutAll}
          onToast={showToast}
        />
      );
    }

    if (screen === 'help') return <HelpCenterPage locale={locale} />;
    if (screen === 'fb')
      return <FeedbackPage locale={locale} isOffline={isOffline} onToast={showToast} />;
    if (screen === 'admin')
      return (
        <AdminDashboardPage
          isAdmin={user.isAdmin}
          locale={locale}
          onToast={(msg) => {
            showToast(msg);
            if (activeProjectId) loadProjectDetail(activeProjectId);
          }}
        />
      );
    if (screen === 'more')
      return (
        <MorePage
          hasActiveProject={Boolean(projectDetail)}
          isAdmin={user.isAdmin}
          locale={locale}
          onNavigate={navigate}
        />
      );

    // Project-scoped screens
    if (!projectDetail) {
      return (
        <ProjectsPage
          projects={projects}
          loading={loadingProjects}
          locale={locale}
          isOffline={isOffline}
          onOpenProject={openProject}
          onCreateProject={() => navigate('create')}
          onJoinByToken={(tok) => {
            setJoinToken(tok);
            navigate('join');
          }}
        />
      );
    }

    const refreshAll = () => {
      if (activeProjectId) loadProjectDetail(activeProjectId);
      loadProjects();
      loadNotifications();
    };

    switch (screen) {
      case 'dash':
        return (
          <DashboardPage
            detail={projectDetail}
            currentUserId={user.id}
            locale={locale}
            isOffline={isOffline}
            onNavigate={navigate}
            onOpenExpense={(expId) => {
              pushHistory(screen, activeProjectId, 'exp', activeProjectId, expId);
              setSelectedExpenseId(expId);
              setScreen('exp');
              window.scrollTo(0, 0);
            }}
            onRefresh={refreshAll}
            onToast={showToast}
          />
        );
      case 'exp':
        return (
          <ExpensesPage
            detail={projectDetail}
            currentUserId={user.id}
            selectedExpenseId={selectedExpenseId}
            onSelectExpense={(expId) => {
              if (expId) {
                pushHistory(screen, activeProjectId, 'exp', activeProjectId, expId);
                setSelectedExpenseId(expId);
                window.scrollTo(0, 0);
              } else {
                goBack();
              }
            }}
            locale={locale}
            isOffline={isOffline}
            onAddNew={() => navigate('add')}
            onEditExpense={(exp) => {
              pushHistory(screen, activeProjectId, 'add', activeProjectId, null);
              setEditingExpense(exp);
              setCloningExpense(null);
              setScreen('add');
              window.scrollTo(0, 0);
            }}
            onCloneExpense={(exp) => {
              pushHistory(screen, activeProjectId, 'add', activeProjectId, null);
              setEditingExpense(null);
              setCloningExpense(exp);
              setScreen('add');
              window.scrollTo(0, 0);
            }}
            onRefresh={refreshAll}
            onToast={showToast}
          />
        );
      case 'add':
        return (
          <ExpenseFormPage
            detail={projectDetail}
            currentUserId={user.id}
            editingExpense={editingExpense}
            cloningExpense={cloningExpense}
            locale={locale}
            isOffline={isOffline}
            onCancel={goBack}
            onSaved={() => {
              setEditingExpense(null);
              setCloningExpense(null);
              refreshAll();
              navigate('exp');
            }}
            onToast={showToast}
          />
        );
      case 'fund':
        return (
          <FundPage
            detail={projectDetail}
            locale={locale}
            isOffline={isOffline}
            onRefresh={refreshAll}
            onToast={showToast}
          />
        );
      case 'settle':
        return (
          <SettlementPage
            detail={projectDetail}
            locale={locale}
            isOffline={isOffline}
            onRefresh={refreshAll}
            onToast={showToast}
          />
        );
      case 'my':
        return (
          <MyFinancePage
            detail={projectDetail}
            currentUserId={user.id}
            locale={locale}
          />
        );
      case 'mem':
        return (
          <MembersPage
            detail={projectDetail}
            currentUserId={user.id}
            locale={locale}
            isOffline={isOffline}
            onRefresh={refreshAll}
            onLeftProject={() => {
              loadProjects();
              exitProject();
            }}
            onToast={showToast}
          />
        );
      case 'rep':
        return (
          <ReportsPage
            detail={projectDetail}
            locale={locale}
            isOffline={isOffline}
            onRefresh={refreshAll}
            onToast={showToast}
          />
        );
      case 'log':
        return <ActivityLogPage detail={projectDetail} locale={locale} />;
      case 'cfg':
        return (
          <ProjectSettingsPage
            detail={projectDetail}
            locale={locale}
            isOffline={isOffline}
            onRefresh={refreshAll}
            onCloneProject={() => navigate('create')}
            onToast={showToast}
          />
        );
      case 'hand':
        return (
          <HandoverPage
            detail={projectDetail}
            currentUserId={user.id}
            locale={locale}
            isOffline={isOffline}
            onRefresh={refreshAll}
            onToast={showToast}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      <AppShell
        user={user}
        locale={locale}
        isOffline={isOffline}
        screen={screen}
        activeProjectName={projectDetail?.project.name ?? null}
        hasActiveProject={Boolean(projectDetail)}
        canAddExpense={canAddExpense}
        onNavigate={navigate}
        onExitProject={exitProject}
      >
        {renderScreen()}
      </AppShell>

      {swipeVisual.active && (
        <div
          aria-hidden="true"
          className={`fixed ${swipeVisual.side === 'left' ? 'left-0' : 'right-0'} z-50 pointer-events-none`}
          style={{
            top: `${Math.max(72, Math.min(window.innerHeight - 72, swipeVisual.y || window.innerHeight / 2))}px`,
            transform: `translate(${
              swipeVisual.side === 'left'
                ? Math.round(swipeVisual.progress * 18)
                : -Math.round(swipeVisual.progress * 18)
            }px, -50%)`,
          }}
        >
          <div
            className={`w-10 h-11 ${
              swipeVisual.side === 'left' ? 'rounded-r-full border-l-0' : 'rounded-l-full border-r-0'
            } shadow-lg flex items-center justify-center border transition-colors ${
              swipeVisual.ready
                ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)] border-[var(--sf-primary)]'
                : 'bg-[var(--sf-surface)] text-[var(--sf-ink)] border-[var(--sf-border)]'
            }`}
          >
            {swipeVisual.side === 'left' ? (
              <ChevronLeft className="w-5 h-5" />
            ) : (
              <ChevronRight className="w-5 h-5" />
            )}
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 bottom-20 lg:bottom-6 z-50 rounded-xl bg-[var(--sf-ink)] text-[var(--sf-bg)] px-4 py-2.5 text-sm font-semibold shadow-lg whitespace-nowrap max-w-[90vw] truncate"
        >
          {toastMsg}
        </div>
      )}
    </>
  );
}
