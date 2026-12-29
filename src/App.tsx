import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  CheckSquare,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { auth, db, googleProvider, testConnection } from './lib/firebase';
import {
  createOwnerTask,
  createWorkspace,
  decideApproval,
  ensureActiveInviteToken,
  hydrateUserAccount,
  joinWorkspaceByCode,
  markNotificationRead,
  regenerateInviteCode,
  removeMember,
  submitManagerTaskAssignment,
  updateBusinessDetails,
  updateMemberMeta,
} from './lib/workspaceService';
import {
  requestTaskReassignment,
  resolveReassignmentRequest,
} from './services/taskRouting';
import { buildInviteUrl, extractErrorMessage, formatTimestamp, roleLabel } from './lib/utils';
import { AvatarCircle } from './components/AvatarCircle';
import { CommandPalette } from './components/CommandPalette';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { OnboardingModal } from './components/OnboardingModal';
import { OverviewView } from './components/OverviewView';
import { TeamView } from './components/TeamView';
import { TasksView } from './components/TasksView';
import { TaskDrawer } from './components/TaskDrawer';
import { ApprovalsView } from './components/ApprovalsView';
import { ChatView } from './components/ChatView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ToastBar } from './components/ToastBar';
import type {
  ActivityLog,
  Business,
  Member,
  NotificationItem,
  ReassignRequest,
  Task,
  TaskAttachment,
  TaskPriority,
  ToastMessage,
  WorkspaceTab,
} from './types/meridian';

const TAB_LABELS: Record<WorkspaceTab, string> = {
  overview: 'Overview',
  team: 'Team',
  tasks: 'Tasks',
  approvals: 'Approvals',
  messages: 'Messages',
  reports: 'Reports',
  settings: 'Settings',
};

function MeridianLogo({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect
        x="2.5"
        y="2.5"
        width="19"
        height="19"
        rx="5"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M7.5 16V8L12 12.5L16.5 8V16"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MeridianApp() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('meridian_theme');
    return saved ? saved === 'dark' : false;
  });

  // Capture shareable ?invite=MRD-XXXX token in sessionStorage so it survives Google Auth
  const [pendingInviteCode, setPendingInviteCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const param = new URLSearchParams(window.location.search).get('invite')?.trim().toUpperCase() || '';
    if (param && /^[A-Z0-9-]+$/.test(param)) {
      sessionStorage.setItem('meridian_pending_invite', param);
      return param;
    }
    return sessionStorage.getItem('meridian_pending_invite') || '';
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [hydrating, setHydrating] = useState(false);

  const [activeBusinessId, setActiveBusinessId] = useState<string>('');
  const [business, setBusiness] = useState<Business | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reassignRequests, setReassignRequests] = useState<ReassignRequest[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const [activeMessageChannel, setActiveMessageChannel] = useState<string | undefined>(undefined);
  const [teamSelectedUid, setTeamSelectedUid] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Task Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'view'>('create');
  const [drawerTask, setDrawerTask] = useState<Task | null>(null);
  const [drawerPreselectedUid, setDrawerPreselectedUid] = useState<string | null>(null);

  // Sync theme to <html class="dark">
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('meridian_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  // Global Cmd+K / Ctrl+K shortcut for CommandPalette
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setNotifOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close notification popover on outside click
  useEffect(() => {
    if (!notifOpen) return;
    function onClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [notifOpen]);

  // Startup Firestore connection check
  useEffect(() => {
    void testConnection();
  }, []);

  const pushToast = useCallback((msg: Omit<ToastMessage, 'id'>) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { ...msg, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Auth listener & Persistent Workspace Hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);

      if (!fbUser) {
        setActiveBusinessId('');
        setBusiness(null);
        setMembers([]);
        setTasks([]);
        setReassignRequests([]);
        setActivityLogs([]);
        setNotifications([]);
        return;
      }

      setHydrating(true);
      try {
        const result = await hydrateUserAccount(fbUser);
        const storedInvite = (sessionStorage.getItem('meridian_pending_invite') || '').trim().toUpperCase();

        if (result.activeBusinessId) {
          // User already belongs to a persisted workspace — never create a duplicate
          setActiveBusinessId(result.activeBusinessId);
          if (storedInvite) {
            sessionStorage.removeItem('meridian_pending_invite');
            setPendingInviteCode('');
            const url = new URL(window.location.href);
            if (url.searchParams.has('invite')) {
              url.searchParams.delete('invite');
              window.history.replaceState({}, '', url.pathname + url.search + url.hash);
            }
          }
        } else if (storedInvite) {
          // Frictionless Employee Invite Link: auto-join owner's workspace as Employee
          try {
            const joined = await joinWorkspaceByCode(
              fbUser,
              storedInvite,
              'employee',
              'Team Member',
            );
            setActiveBusinessId(joined.businessId);
            sessionStorage.removeItem('meridian_pending_invite');
            setPendingInviteCode('');
            const url = new URL(window.location.href);
            if (url.searchParams.has('invite')) {
              url.searchParams.delete('invite');
              window.history.replaceState({}, '', url.pathname + url.search + url.hash);
            }
            pushToast({
              title: `Joined ${joined.businessName} as Employee`,
              tone: 'success',
            });
          } catch (joinErr) {
            console.error('Auto-join via invite link failed:', joinErr);
            setActiveBusinessId('');
            pushToast({
              title: 'Invite link could not be applied',
              description: joinErr instanceof Error ? joinErr.message : 'Check the code and try again.',
              tone: 'warning',
            });
          }
        } else {
          setActiveBusinessId('');
        }
      } catch (err) {
        console.error('Hydration failed:', err);
        pushToast({
          title: 'Could not load workspace',
          description: 'Please retry signing in.',
          tone: 'error',
        });
      } finally {
        setHydrating(false);
      }
    });
    return unsub;
  }, [pushToast]);

  // Load Business document when activeBusinessId changes
  useEffect(() => {
    if (!authReady || !user || !activeBusinessId) {
      setBusiness(null);
      return;
    }

    let cancelled = false;
    getDoc(doc(db, 'businesses', activeBusinessId))
      .then((snap) => {
        if (!cancelled) {
          if (snap.exists()) setBusiness(snap.data() as Business);
          else setActiveBusinessId('');
        }
      })
      .catch((err) => {
        console.error('Failed to read business:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, activeBusinessId]);

  // Live Listeners: members, tasks, notifications
  useEffect(() => {
    if (!authReady || !user || !activeBusinessId) return;

    const unsubMembers = onSnapshot(
      query(collection(db, `businesses/${activeBusinessId}/members`), limit(100)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as Member));
      },
      (err) => console.error('Members listener error:', err),
    );

    const unsubTasks = onSnapshot(
      query(
        collection(db, `businesses/${activeBusinessId}/tasks`),
        orderBy('createdAt', 'desc'),
        limit(100),
      ),
      (snap) => {
        setTasks(snap.docs.map((d) => d.data() as Task));
      },
      (err) => {
        console.error('Tasks listener error:', err);
        pushToast({
          title: 'Could not load tasks',
          description: extractErrorMessage(err, 'Check workspace permissions and refresh.'),
          tone: 'error',
        });
      },
    );

    const unsubNotifs = onSnapshot(
      query(
        collection(db, `businesses/${activeBusinessId}/notifications`),
        where('recipientUid', 'in', [user.uid, 'all']),
        limit(40),
      ),
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as NotificationItem));
      },
      (err) => console.error('Notifications listener error:', err),
    );

    return () => {
      unsubMembers();
      unsubTasks();
      unsubNotifs();
    };
  }, [authReady, user, activeBusinessId]);

  const currentMember = useMemo<Member | null>(() => {
    if (!user) return null;
    const found = members.find((m) => m.uid === user.uid);
    if (found) return found;
    if (business && business.ownerUid === user.uid) {
      return {
        uid: user.uid,
        businessId: business.id,
        displayName: user.displayName || 'Owner',
        email: user.email || '',
        photoURL: user.photoURL || '',
        role: 'owner',
        title: 'Founder & Owner',
        employeeCode: 'OWN-001',
        status: 'active',
      };
    }
    return null;
  }, [user, members, business]);

  // Owner & Manager live listener for approval-gated reassignRequests
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !activeBusinessId ||
      (currentMember?.role !== 'owner' && currentMember?.role !== 'manager')
    ) {
      setReassignRequests([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, `businesses/${activeBusinessId}/reassignRequests`),
        orderBy('createdAt', 'desc'),
        limit(100),
      ),
      (snap) => setReassignRequests(snap.docs.map((d) => d.data() as ReassignRequest)),
      (err) => console.error('Reassign requests listener error:', err),
    );
    return unsub;
  }, [authReady, user, activeBusinessId, currentMember?.role]);

  // Owner-only Activity Logs listener
  useEffect(() => {
    if (!authReady || !user || !activeBusinessId || currentMember?.role !== 'owner') {
      setActivityLogs([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, `businesses/${activeBusinessId}/activityLogs`),
        orderBy('createdAt', 'desc'),
        limit(60),
      ),
      (snap) => setActivityLogs(snap.docs.map((d) => d.data() as ActivityLog)),
      (err) => console.error('Activity logs error:', err),
    );
    return unsub;
  }, [authReady, user, activeBusinessId, currentMember?.role]);

  // Guard owner-only tabs if role changes
  useEffect(() => {
    if (
      currentMember &&
      currentMember.role !== 'owner' &&
      (activeTab === 'approvals' || activeTab === 'reports')
    ) {
      setActiveTab('overview');
    }
  }, [currentMember, activeTab]);

  // Sync live task updates to open drawer
  useEffect(() => {
    if (drawerOpen && drawerMode === 'view' && drawerTask) {
      const fresh = tasks.find((t) => t.id === drawerTask.id);
      if (fresh) setDrawerTask(fresh);
    }
  }, [tasks, drawerOpen, drawerMode, drawerTask]);

  async function handleGoogleSignIn() {
    // Re-persist any URL ?invite token in sessionStorage immediately before OAuth popup
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('invite')?.trim().toUpperCase() || '';
      if (param && /^[A-Z0-9-]+$/.test(param)) {
        sessionStorage.setItem('meridian_pending_invite', param);
        setPendingInviteCode(param);
      }
    }
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast({ title: 'Signed in with Google', tone: 'success' });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'auth/popup-closed-by-user') {
        pushToast({
          title: 'Sign in failed',
          description: err instanceof Error ? err.message : 'Please try again.',
          tone: 'error',
        });
      }
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setActiveTab('overview');
    setMobileNavOpen(false);
    setNotifOpen(false);
    pushToast({ title: 'Signed out' });
  }

  async function handleCreateWorkspace(name: string, industry: string) {
    if (!user) return;
    const created = await createWorkspace(user, name, industry);
    setBusiness(created);
    setActiveBusinessId(created.id);
    pushToast({ title: 'Workspace created', description: created.name, tone: 'success' });
  }

  async function handleJoinWorkspace(
    code: string,
    role: 'manager' | 'employee',
    title: string,
  ) {
    if (!user) return;
    const joined = await joinWorkspaceByCode(user, code, role, title);
    setActiveBusinessId(joined.businessId);
    pushToast({
      title: `Joined ${joined.businessName}`,
      description: `Role: ${role}`,
      tone: 'success',
    });
  }

  function copyText(text: string, label: string) {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    pushToast({ title: `${label} copied`, description: text, tone: 'success' });
  }

  function navigateTo(tab: WorkspaceTab) {
    setActiveTab(tab);
    setMobileNavOpen(false);
  }

  function openCreateTaskDrawer(preselectedUid?: string | null) {
    setDrawerPreselectedUid(preselectedUid || null);
    setDrawerTask(null);
    setDrawerMode('create');
    setDrawerOpen(true);
  }

  const isOwner = currentMember?.role === 'owner';
  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );
  const pendingApprovalCount = useMemo(
    () =>
      tasks.filter((t) => t.status === 'pending_owner_approval').length +
      reassignRequests.filter((r) => r.status === 'pending').length,
    [tasks, reassignRequests],
  );

  // Navigation items strictly filtered by role (hide Approvals & Reports from non-Owners)
  const navItems = useMemo(() => {
    const items: {
      id: WorkspaceTab;
      label: string;
      icon: typeof LayoutDashboard;
      badge?: number;
      badgeTone?: 'warning' | 'default';
    }[] = [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'team', label: 'Team', icon: Users },
      { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    ];
    if (isOwner) {
      items.push({
        id: 'approvals',
        label: 'Approvals',
        icon: ShieldCheck,
        badge: pendingApprovalCount || undefined,
        badgeTone: 'warning',
      });
    }
    items.push({ id: 'messages', label: 'Messages', icon: MessageSquare });
    if (isOwner) {
      items.push({ id: 'reports', label: 'Reports', icon: BarChart3 });
    }
    items.push({ id: 'settings', label: 'Settings', icon: Settings });
    return items;
  }, [isOwner, pendingApprovalCount]);

  // Loading / Hydration screen
  if (!authReady || hydrating) {
    return (
      <div className="min-h-screen canvas-bg ink-primary flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <MeridianLogo className="w-6 h-6 ink-primary" />
          <p className="font-mono text-[12px] ink-muted">Loading workspace...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated Landing Page
  if (!user) {
    return (
      <>
        <ToastBar toasts={toasts} onDismiss={dismissToast} />
        <LandingPage
          isDark={isDark}
          pendingInviteCode={pendingInviteCode}
          onToggleTheme={() => setIsDark((d) => !d)}
          onGoogleSignIn={handleGoogleSignIn}
          authLoading={authLoading}
        />
      </>
    );
  }

  // Authenticated but NO existing workspace -> Onboarding
  if (!activeBusinessId || !business || !currentMember) {
    return (
      <>
        <ToastBar toasts={toasts} onDismiss={dismissToast} />
        <OnboardingModal
          user={user}
          initialInviteCode={pendingInviteCode}
          onCreateWorkspace={handleCreateWorkspace}
          onJoinWorkspace={async (code, role, title) => {
            await handleJoinWorkspace(code, role, title);
            sessionStorage.removeItem('meridian_pending_invite');
            setPendingInviteCode('');
            const url = new URL(window.location.href);
            if (url.searchParams.has('invite')) {
              url.searchParams.delete('invite');
              window.history.replaceState({}, '', url.pathname + url.search + url.hash);
            }
          }}
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Workspace Brand */}
      <div className="h-[56px] px-4 flex items-center justify-between border-b line-border shrink-0">
        <button
          type="button"
          onClick={() => navigateTo('overview')}
          className="flex items-center gap-2.5 min-w-0 text-left"
        >
          <MeridianLogo className="w-5 h-5 ink-primary shrink-0" />
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold tracking-[-0.02em] ink-primary truncate leading-tight">
              {business.name}
            </p>
            <p className="font-mono text-[10px] ink-muted leading-tight mt-0.5 truncate">
              Meridian
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1 rounded ink-muted hover:text-[var(--text-primary)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Nav */}
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-[13px] transition-colors ${
                active
                  ? 'subtle-bg ink-primary font-medium'
                  : 'ink-muted hover:text-[var(--text-primary)] hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge ? (
                <span
                  className={`font-mono text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded ${
                    item.badgeTone === 'warning'
                      ? 'bg-[#D97706]/12 text-[#D97706] dark:bg-[#FBBF24]/15 dark:text-[#FBBF24]'
                      : 'subtle-bg ink-muted'
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Bottom Profile + Theme + Sign out */}
      <div className="p-2.5 border-t line-border space-y-2 shrink-0">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <AvatarCircle
            src={currentMember.photoURL}
            name={currentMember.displayName}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium ink-primary truncate leading-tight">
              {currentMember.displayName}
            </p>
            <p className="font-mono text-[10px] ink-muted truncate mt-0.5">
              {roleLabel(currentMember.role)} · {currentMember.employeeCode}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 px-1">
          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border line-border surface-bg text-[11.5px] font-medium ink-muted hover:text-[var(--text-primary)] transition-colors"
            aria-label="Toggle theme"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border line-border surface-bg text-[11.5px] font-medium ink-muted hover:text-[var(--text-primary)] transition-colors"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen canvas-bg ink-primary flex">
      <ToastBar toasts={toasts} onDismiss={dismissToast} />

      {/* Desktop Left Sidebar (240px) */}
      <aside className="hidden lg:block w-[240px] shrink-0 surface-bg border-r line-border sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Collapsible Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/35"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-[240px] max-w-[82vw] h-full surface-bg border-r line-border z-10">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header (56px) */}
        <header className="sticky top-0 z-30 h-[56px] surface-bg border-b line-border px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          {/* Left: Mobile toggle + Breadcrumbs */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 rounded-md border line-border ink-muted hover:text-[var(--text-primary)]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 text-[13px] min-w-0">
              <span className="hidden sm:inline ink-muted truncate max-w-[180px]">
                {business.name}
              </span>
              <ChevronRight className="hidden sm:inline w-3.5 h-3.5 ink-muted shrink-0" />
              <span className="font-medium ink-primary truncate">
                {TAB_LABELS[activeTab]}
              </span>
            </div>
          </div>

          {/* Right: Cmd+K Search + Notification Bell + Assign Task */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-md border line-border canvas-bg text-[12.5px] ink-muted hover:text-[var(--text-primary)] transition-colors"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Search...</span>
              <kbd className="hidden md:inline font-mono text-[10px] px-1.5 py-0.5 rounded surface-bg border line-border ink-muted">
                ⌘K
              </kbd>
            </button>

            {/* Notification Bell Popover */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative p-2 rounded-md border line-border surface-bg ink-muted hover:text-[var(--text-primary)] transition-colors"
              >
                <Bell className="w-3.5 h-3.5" />
                {unreadNotifCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#D97706] dark:bg-[#FBBF24]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg surface-bg border line-border shadow-[0_12px_32px_rgba(0,0,0,0.08)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)] overflow-hidden z-50">
                  <div className="px-3.5 py-2.5 border-b line-border flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold ink-primary">
                      Notifications
                    </span>
                    {unreadNotifCount > 0 && (
                      <span className="font-mono text-[10px] text-[#D97706] dark:text-[#FBBF24] tabular-nums">
                        {unreadNotifCount} unread
                      </span>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-3.5 py-6 text-center text-[12.5px] ink-muted">
                        All caught up.
                      </p>
                    ) : (
                      notifications.map((n, idx) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.read) void markNotificationRead(business.id, n.id);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors ${
                            idx > 0 ? 'border-t line-border' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-[12.5px] leading-snug ${
                                n.read ? 'ink-muted font-normal' : 'ink-primary font-medium'
                              }`}
                            >
                              {n.title}
                            </p>
                            {!n.read && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#D97706] dark:bg-[#FBBF24] mt-1.5 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11.5px] ink-muted mt-0.5 line-clamp-2">
                            {n.body}
                          </p>
                          <p className="font-mono text-[10px] ink-muted mt-1 tabular-nums">
                            {formatTimestamp(n.createdAt)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {isOwner ? (
              <button
                type="button"
                onClick={() => openCreateTaskDrawer(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-primary text-[12.5px] font-medium shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Assign Task</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('tasks')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-primary text-[12.5px] font-medium shrink-0"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">My Tasks</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-16">
          {activeTab === 'overview' && (
            <OverviewView
              currentMember={currentMember}
              members={members}
              tasks={tasks}
              reassignRequests={reassignRequests}
              activityLogs={activityLogs}
              onApproveDecision={async (task, decision) => {
                try {
                  const res = await decideApproval(business.id, task, currentMember, decision, '');
                  pushToast({
                    title: res.toastTitle,
                    description:
                      decision === 'reject' && task.assignmentType !== 'reassign_request'
                        ? 'Manager notified'
                        : undefined,
                    tone: decision === 'approve' ? 'success' : 'default',
                  });
                } catch (err) {
                  pushToast({
                    title: 'Could not process approval',
                    description: err instanceof Error ? err.message : 'Please try again.',
                    tone: 'error',
                  });
                }
              }}
              onResolveReassign={async (req, decision) => {
                try {
                  const res = await resolveReassignmentRequest(
                    business.id,
                    req.id,
                    decision,
                    currentMember.uid,
                    currentMember.displayName,
                    '',
                  );
                  pushToast({
                    title: res.toastTitle,
                    tone: decision === 'approve' ? 'success' : 'default',
                  });
                } catch (err) {
                  pushToast({
                    title: 'Could not process reassignment',
                    description: err instanceof Error ? err.message : 'Please try again.',
                    tone: 'error',
                  });
                }
              }}
              onSelectTask={(task) => {
                setDrawerTask(task);
                setDrawerMode('view');
                setDrawerOpen(true);
              }}
              onNavigate={navigateTo}
            />
          )}

          {activeTab === 'team' && (
            <TeamView
              business={business}
              members={members}
              tasks={tasks}
              currentMember={currentMember}
              initialSelectedUid={teamSelectedUid}
              onEnsureInvite={async () => {
                await ensureActiveInviteToken(business, currentMember);
              }}
              onRegenerateInvite={async () => {
                const nextCode = await regenerateInviteCode(business, currentMember);
                setBusiness({ ...business, inviteCode: nextCode });
                pushToast({
                  title: 'Invite link regenerated',
                  description: nextCode,
                  tone: 'success',
                });
              }}
              onRemoveMember={async (member) => {
                await removeMember(business.id, member, currentMember);
                pushToast({
                  title: `${member.displayName} removed`,
                  description: 'Logged in Activity Log',
                  tone: 'default',
                });
              }}
              onUpdateMemberMeta={async (target, updates) => {
                await updateMemberMeta(
                  business.id,
                  target.uid,
                  updates,
                  currentMember,
                  target.displayName,
                );
                pushToast({ title: `Updated ${target.displayName}`, tone: 'success' });
              }}
              onQuickAssignTask={(member) => openCreateTaskDrawer(member.uid)}
              onOpenMessage={(member) => {
                setActiveMessageChannel(member.uid);
                navigateTo('messages');
              }}
              onSelectTask={(task) => {
                setDrawerTask(task);
                setDrawerMode('view');
                setDrawerOpen(true);
              }}
              onCopyInvite={() => copyText(business.inviteCode, 'Invite code')}
              onCopyInviteLink={() =>
                copyText(buildInviteUrl(business.inviteCode), 'Employee invite link')
              }
              onToast={pushToast}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              tasks={tasks}
              reassignRequests={reassignRequests}
              members={members}
              currentMember={currentMember}
              onOpenNewTask={() => openCreateTaskDrawer(null)}
              onSelectTask={(task) => {
                setDrawerTask(task);
                setDrawerMode('view');
                setDrawerOpen(true);
              }}
              onManagerAssign={async (payload) => {
                const req = await submitManagerTaskAssignment(
                  business.id,
                  currentMember,
                  payload,
                  tasks,
                  members,
                );
                pushToast({
                  title: 'Sent for owner approval',
                  description: `${req.taskCode} → ${req.broadcastAll ? 'All employees' : req.targetEmployeeCode}`,
                  tone: 'success',
                });
              }}
              onRequestReassign={async (payload) => {
                const req = await requestTaskReassignment(business.id, {
                  taskId: payload.sourceTask.id,
                  taskCode: payload.sourceTask.taskCode,
                  taskTitle: payload.sourceTask.title,
                  fromUid: payload.fromUid,
                  fromEmpCode: payload.fromEmpCode,
                  fromName: payload.fromName,
                  toEmpCode: payload.toEmpCode,
                  reason: payload.reason,
                  requestedByUid: currentMember.uid,
                  requestedByName: currentMember.displayName,
                  ownerUid: business.ownerUid,
                });
                pushToast({
                  title: 'Reassign request sent',
                  description: `${req.taskCode}: ${req.fromEmpCode || 'ALL'} → ${req.toEmpCode} (awaiting Owner approval)`,
                  tone: 'success',
                });
              }}
              onCopyCode={(code) => copyText(code, 'Task ID')}
            />
          )}

          {activeTab === 'approvals' && isOwner && (
            <ApprovalsView
              tasks={tasks}
              reassignRequests={reassignRequests}
              onDecide={async (task, decision, note) => {
                try {
                  const res = await decideApproval(business.id, task, currentMember, decision, note);
                  pushToast({
                    title: res.toastTitle,
                    description:
                      decision === 'reject' && task.assignmentType !== 'reassign_request'
                        ? 'Manager notified'
                        : undefined,
                    tone: decision === 'approve' ? 'success' : 'default',
                  });
                } catch (err) {
                  pushToast({
                    title: 'Could not process approval',
                    description: err instanceof Error ? err.message : 'Please try again.',
                    tone: 'error',
                  });
                  throw err;
                }
              }}
              onResolveReassign={async (req, decision, note) => {
                try {
                  const res = await resolveReassignmentRequest(
                    business.id,
                    req.id,
                    decision,
                    currentMember.uid,
                    currentMember.displayName,
                    note,
                  );
                  pushToast({
                    title: res.toastTitle,
                    tone: decision === 'approve' ? 'success' : 'default',
                  });
                } catch (err) {
                  pushToast({
                    title: 'Could not process reassignment',
                    description: err instanceof Error ? err.message : 'Please try again.',
                    tone: 'error',
                  });
                  throw err;
                }
              }}
            />
          )}

          {activeTab === 'messages' && (
            <ChatView
              businessId={business.id}
              currentMember={currentMember}
              members={members}
              initialChannel={activeMessageChannel}
              onToast={pushToast}
            />
          )}

          {activeTab === 'reports' && isOwner && (
            <ReportsView
              isDark={isDark}
              members={members}
              tasks={tasks}
              activityLogs={activityLogs}
              onUpdateMemberMeta={async (target, updates) => {
                await updateMemberMeta(
                  business.id,
                  target.uid,
                  updates,
                  currentMember,
                  target.displayName,
                );
                pushToast({ title: `Updated ${target.displayName}`, tone: 'success' });
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              business={business}
              currentMember={currentMember}
              isDark={isDark}
              onToggleTheme={() => setIsDark((d) => !d)}
              onCopyInvite={() => copyText(business.inviteCode, 'Invite code')}
              onCopyInviteLink={() =>
                copyText(buildInviteUrl(business.inviteCode), 'Employee invite link')
              }
              onRegenerateInvite={async () => {
                const nextCode = await regenerateInviteCode(business, currentMember);
                setBusiness({ ...business, inviteCode: nextCode });
                pushToast({
                  title: 'Invite code rotated',
                  description: nextCode,
                  tone: 'success',
                });
              }}
              onUpdateBusiness={async (updates) => {
                await updateBusinessDetails(business.id, updates, currentMember);
                setBusiness({ ...business, ...updates });
                pushToast({ title: 'Workspace saved', tone: 'success' });
              }}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Cmd+K Command Palette */}
      <CommandPalette
        open={paletteOpen}
        isDark={isDark}
        isOwner={isOwner}
        members={members}
        tasks={tasks}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(tab) => {
          navigateTo(tab);
          setPaletteOpen(false);
        }}
        onSelectTask={(task) => {
          setDrawerTask(task);
          setDrawerMode('view');
          setDrawerOpen(true);
          setPaletteOpen(false);
        }}
        onSelectMember={(member) => {
          setTeamSelectedUid(member.uid);
          navigateTo('team');
          setPaletteOpen(false);
        }}
        onNewTask={() => {
          openCreateTaskDrawer(null);
          setPaletteOpen(false);
        }}
        onToggleTheme={() => {
          setIsDark((d) => !d);
          setPaletteOpen(false);
        }}
      />

      {/* Task Slide-over Drawer */}
      <TaskDrawer
        open={drawerOpen}
        mode={drawerMode}
        task={drawerTask}
        preselectedUid={drawerPreselectedUid}
        businessId={business.id}
        currentMember={currentMember}
        members={members}
        onClose={() => setDrawerOpen(false)}
        onToast={pushToast}
        onCreateTask={async (payload: {
          title: string;
          description: string;
          priority: TaskPriority;
          startDate: string;
          deadline: string;
          assignedToUids: string[];
          broadcastAll: boolean;
          targetEmployeeCode?: string;
          attachments: TaskAttachment[];
        }) => {
          const created = await createOwnerTask(business.id, currentMember, payload, members);
          pushToast({
            title: `Task ${created.taskCode} issued`,
            description:
              created.targetType === 'all' || created.broadcastAll
                ? 'Broadcast to All Employees'
                : created.assignedToName
                  ? `Assigned to ${created.assignedToName}${created.assignedToEmpCode ? ` (${created.assignedToEmpCode})` : ''}`
                  : created.title,
            tone: 'success',
          });
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MeridianApp />
    </ErrorBoundary>
  );
}
