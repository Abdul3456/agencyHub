import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Hash,
  Link2,
  List,
  Minus,
  Moon,
  Network,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { GENERATED_AVATARS } from '../types/meridian';
import { AvatarCircle } from './AvatarCircle';

interface LandingPageProps {
  isDark: boolean;
  pendingInviteCode?: string;
  onToggleTheme: () => void;
  onGoogleSignIn: () => void;
  authLoading: boolean;
}

const ROLE_COLUMNS = [
  {
    name: 'Owner',
    tag: 'Full control',
    summary: 'Runs the workspace, approves requests, and sees private business numbers.',
    items: [
      { label: 'Send invite link & manage roles', allowed: true },
      { label: 'Assign tasks to one person or all staff', allowed: true },
      { label: 'Approve or reject manager requests', allowed: true },
      { label: 'See reports, ratings & optional salaries', allowed: true },
      { label: 'Delete any message in #group', allowed: true },
    ],
  },
  {
    name: 'Manager',
    tag: 'Team lead',
    summary: 'Completes assigned work and prepares delegations, but cannot bypass your approval.',
    items: [
      { label: 'Complete own assigned tasks & proof', allowed: true },
      { label: 'Prepare Task ID delegations for staff', allowed: true },
      { label: 'View team directory & message 1:1', allowed: true },
      { label: 'Send tasks without Owner approval', allowed: false },
      { label: 'See reports, salaries or delete messages', allowed: false },
    ],
  },
  {
    name: 'Employee',
    tag: 'Team member',
    summary: 'Joins automatically via invite link with a calm view focused only on their tasks.',
    items: [
      { label: 'Join automatically as Employee', allowed: true },
      { label: 'Start tasks & update progress', allowed: true },
      { label: 'Upload files, links or voice proof', allowed: true },
      { label: 'Join #group chat & 1:1 messages', allowed: true },
      { label: 'Assign tasks or view private reports', allowed: false },
    ],
  },
] as const;

export function LandingPage({
  isDark,
  pendingInviteCode,
  onToggleTheme,
  onGoogleSignIn,
  authLoading,
}: LandingPageProps) {
  // Interactive hero preview state
  const [dispatchTarget, setDispatchTarget] = useState<'emp' | 'all'>('emp');
  const [approvalState, setApprovalState] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [messageDeleted, setMessageDeleted] = useState(false);

  // Interactive view mode preview state
  const [previewMode, setPreviewMode] = useState<'list' | 'map'>('map');

  return (
    <div className="min-h-screen canvas-bg ink-primary flex flex-col scroll-smooth">
      {/* Sticky Header with 1px bottom border & glass blur */}
      <header className="sticky top-0 z-40 h-14 border-b line-border bg-[var(--bg-canvas)]/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-5 sm:px-6 flex items-center justify-between gap-4">
          <a
            href="#"
            className="flex items-center gap-2 font-semibold text-[15px] tracking-[-0.02em] ink-primary whitespace-nowrap shrink-0"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="2.5"
                y="2.5"
                width="19"
                height="19"
                rx="5"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <path
                d="M7.5 16V8L12 12.5L16.5 8V16"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Meridian</span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-[13px] ink-muted"
          >
            <a
              href="#how-it-works"
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              How it works
            </a>
            <a
              href="#roles"
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              Roles
            </a>
            <a
              href="#views"
              className="hover:text-[var(--text-primary)] transition-colors"
            >
              Views
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-8 h-8 rounded-md flex items-center justify-center ink-muted hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={authLoading}
              className="px-3.5 py-1.5 rounded-md btn-secondary text-[13px] font-medium whitespace-nowrap shrink-0"
            >
              Sign in
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. Tight Asymmetric Split Hero (Fits Comfortably Above the Fold) */}
        <section className="relative border-b line-border">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.3] dark:opacity-[0.16]"
            style={{
              backgroundImage: isDark
                ? 'radial-gradient(rgba(237,237,235,0.22) 1px, transparent 1px)'
                : 'radial-gradient(rgba(17,17,17,0.16) 1px, transparent 1px)',
              backgroundSize: '28px 28px',
              maskImage: 'radial-gradient(ellipse 75% 70% at 65% 42%, black 15%, transparent 75%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 75% 70% at 65% 42%, black 15%, transparent 75%)',
            }}
          />

          <div className="relative max-w-6xl mx-auto px-5 sm:px-6 pt-9 pb-12 sm:pt-12 sm:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-9 lg:gap-10 items-center">
              {/* Left Column (5 cols) */}
              <div className="lg:col-span-5">
                <p className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase ink-muted">
                  SIMPLE TEAM CONTROL
                </p>

                <h1 className="mt-3 text-[clamp(2.15rem,4vw,3.2rem)] font-semibold tracking-[-0.03em] leading-[1.06] ink-primary text-balance">
                  Your team works. You stay in control.
                </h1>

                <p className="mt-4 text-[15px] leading-[1.6] ink-muted max-w-md">
                  Send an invite link so employees join automatically, assign tasks with a Task ID, approve every manager delegation before it goes live, and moderate group chats in one calm workspace.
                </p>

                {pendingInviteCode && (
                  <div className="mt-4 inline-flex items-center gap-2.5 px-3 py-2 rounded-md surface-bg border line-border text-[12.5px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] dark:bg-[#4ADE80] shrink-0" />
                    <span className="ink-muted">
                      Invited to{' '}
                      <span className="font-mono font-medium ink-primary">{pendingInviteCode}</span>
                      {' · joins as Employee'}
                    </span>
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    disabled={authLoading}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md btn-primary text-[13.5px] font-medium whitespace-nowrap shrink-0"
                  >
                    <span>
                      {authLoading
                        ? 'Connecting...'
                        : pendingInviteCode
                          ? 'Accept invite with Google'
                          : 'Continue with Google'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <a
                    href="#how-it-works"
                    className="inline-flex items-center px-4 py-2.5 rounded-md btn-secondary text-[13.5px] font-medium whitespace-nowrap shrink-0"
                  >
                    How it works
                  </a>
                </div>
              </div>

              {/* Right Column (7 cols): Beginner-Friendly Interactive Workspace Window */}
              <div className="lg:col-span-7 space-y-3">
                <div className="rounded-2xl surface-bg border line-border overflow-hidden shadow-[0_18px_46px_-22px_rgba(0,0,0,0.12)] dark:shadow-[0_22px_56px_-18px_rgba(0,0,0,0.65)]">
                  {/* Window Chrome Top Bar */}
                  <div className="h-10 px-4 border-b line-border subtle-bg flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                        <span className="w-2.5 h-2.5 rounded-full bg-black/12 dark:bg-white/15" />
                        <span className="w-2.5 h-2.5 rounded-full bg-black/12 dark:bg-white/15" />
                        <span className="w-2.5 h-2.5 rounded-full bg-black/12 dark:bg-white/15" />
                      </div>
                      <span className="text-[12.5px] font-medium ink-primary truncate">
                        Northstar Operations
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded surface-bg border line-border ink-muted tabular-nums shrink-0">
                      MRD-9GMR
                    </span>
                  </div>

                  <div className="divide-y line-border">
                    {/* 1. Owner Task Dispatch Toggle */}
                    <div className="p-4 sm:px-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded subtle-bg border line-border ink-primary tabular-nums shrink-0">
                            TSK-4082
                          </span>
                          <span className="text-[13.5px] font-medium ink-primary truncate">
                            Audit Q1 supplier contracts
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-[#D97706] dark:text-[#FBBF24] shrink-0">
                          Due Friday
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center p-0.5 rounded-md subtle-bg border line-border">
                          <button
                            type="button"
                            onClick={() => setDispatchTarget('emp')}
                            className={`px-2.5 py-1 rounded text-[11.5px] font-medium transition-colors ${
                              dispatchTarget === 'emp'
                                ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                                : 'ink-muted hover:text-[var(--text-primary)]'
                            }`}
                          >
                            Only EMP-104
                          </button>
                          <button
                            type="button"
                            onClick={() => setDispatchTarget('all')}
                            className={`px-2.5 py-1 rounded text-[11.5px] font-medium transition-colors ${
                              dispatchTarget === 'all'
                                ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                                : 'ink-muted hover:text-[var(--text-primary)]'
                            }`}
                          >
                            All staff
                          </button>
                        </div>

                        <div className="flex items-center gap-2 text-[12px] ink-muted">
                          {dispatchTarget === 'emp' ? (
                            <>
                              <AvatarCircle
                                src={GENERATED_AVATARS.employee}
                                name="Amara Osei"
                                size="xs"
                              />
                              <span>
                                Sent to <span className="ink-primary font-medium">Amara Osei</span>
                              </span>
                            </>
                          ) : (
                            <span className="text-[12px] ink-primary font-medium">
                              Sent to all 12 employees
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 2. Manager Request -> Plain-language Owner Approval */}
                    <div className="p-4 sm:px-5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-medium ink-muted">
                          Manager request
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            approvalState === 'approved'
                              ? 'text-[#16A34A] dark:text-[#4ADE80]'
                              : approvalState === 'rejected'
                                ? 'text-[#DC2626] dark:text-[#F87171]'
                                : 'text-[#D97706] dark:text-[#FBBF24]'
                          }`}
                        >
                          {approvalState === 'pending'
                            ? 'Needs your approval'
                            : approvalState === 'approved'
                              ? 'Approved & sent'
                              : 'Declined & held back'}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg canvas-bg border line-border px-3.5 py-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarCircle
                            src={GENERATED_AVATARS.managerFemale}
                            name="Elena Chen"
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-medium ink-primary truncate">
                              Elena wants to send <span className="font-mono text-[12px]">TSK-4082</span>
                            </p>
                            <p className="text-[12px] ink-muted truncate">
                              To Amara Osei (EMP-104)
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {approvalState === 'pending' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setApprovalState('approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white text-[12px] font-medium transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setApprovalState('rejected')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md btn-secondary text-[12px] font-medium text-[#DC2626] dark:text-[#F87171]"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setApprovalState('pending')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md btn-secondary text-[11.5px] font-medium ink-muted"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 3. Company Group Message with Subtle Delete Icon */}
                    <div className="p-4 sm:px-5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium ink-muted">
                          <Hash className="w-3 h-3" />
                          Company Group
                        </span>
                        <span className="font-mono text-[10.5px] ink-muted tabular-nums">
                          10:42 AM
                        </span>
                      </div>

                      {messageDeleted ? (
                        <div className="flex items-center justify-between gap-3 rounded-lg subtle-bg border line-border px-3.5 py-2.5 text-[12px]">
                          <span className="ink-muted">
                            Removed by Owner · saved in workspace history
                          </span>
                          <button
                            type="button"
                            onClick={() => setMessageDeleted(false)}
                            className="font-medium ink-primary hover:underline shrink-0"
                          >
                            Undo
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3 rounded-lg canvas-bg border line-border px-3.5 py-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <AvatarCircle
                              src={GENERATED_AVATARS.managerMale}
                              name="Jonas Weber"
                              size="xs"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[12.5px] font-medium ink-primary">
                                  Jonas Weber
                                </span>
                                <span className="text-[11px] ink-muted">Manager</span>
                              </div>
                              <p className="text-[12.5px] ink-muted mt-0.5 truncate">
                                Supplier deck updated to v3 — please ignore the old file.
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setMessageDeleted(true)}
                            aria-label="Delete message"
                            title="Delete message (Owner only)"
                            className="p-1.5 rounded-md ink-muted hover:text-[#DC2626] dark:hover:text-[#F87171] hover:bg-[#DC2626]/10 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Compact 3-Step Caption Bar Directly Under the Mockup */}
                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11.5px] font-mono ink-muted tabular-nums">
                  <span>01 Invite via link</span>
                  <span aria-hidden="true">·</span>
                  <span>02 Assign with Task ID</span>
                  <span aria-hidden="true">·</span>
                  <span>03 Approve &amp; review</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. How You Work Here (3 Practical Steps) */}
        <section id="how-it-works" className="border-b line-border surface-bg">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 pt-14 pb-6">
            <p className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase ink-muted">
              HOW YOU WORK HERE
            </p>
            <h2 className="mt-2 text-[clamp(1.5rem,2.6vw,2rem)] font-semibold tracking-[-0.025em] ink-primary">
              Three simple steps to run your team.
            </h2>
          </div>

          <div className="max-w-6xl mx-auto px-5 sm:px-6 pb-14">
            <div className="rounded-xl border line-border overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x line-border canvas-bg">
              <div className="p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <Link2 className="w-4 h-4 ink-primary" />
                  <span className="font-mono text-[11px] ink-muted tabular-nums">Step 01</span>
                </div>
                <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.015em] ink-primary">
                  Share one invite link
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.6] ink-muted">
                  Send your workspace link to new hires. They sign in with Google and join automatically as Employees. You can promote anyone to Manager with one click.
                </p>
              </div>

              <div className="p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <Hash className="w-4 h-4 ink-primary" />
                  <span className="font-mono text-[11px] ink-muted tabular-nums">Step 02</span>
                </div>
                <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.015em] ink-primary">
                  Assign with a Task ID
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.6] ink-muted">
                  Every task gets a short ID like <span className="font-mono text-[12px] ink-primary">TSK-4082</span>. Enter one Employee ID to assign it directly, or leave it blank to send it to everyone.
                </p>
              </div>

              <div className="p-6 sm:p-7">
                <div className="flex items-center justify-between">
                  <ShieldCheck className="w-4 h-4 ink-primary" />
                  <span className="font-mono text-[11px] ink-muted tabular-nums">Step 03</span>
                </div>
                <h3 className="mt-4 text-[15px] font-semibold tracking-[-0.015em] ink-primary">
                  Approve &amp; review privately
                </h3>
                <p className="mt-2 text-[13.5px] leading-[1.6] ink-muted">
                  Manager requests wait for your approval before going live. Track completed proof, ratings, salaries, and reports in a view only you can see.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Who Can Do What (3-Column Side-by-Side Comparison) */}
        <section id="roles" className="border-b line-border canvas-bg">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 py-14 sm:py-18">
            <div className="max-w-xl mb-8">
              <p className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase ink-muted">
                WHO CAN DO WHAT
              </p>
              <h2 className="mt-2 text-[clamp(1.5rem,2.6vw,2rem)] font-semibold tracking-[-0.025em] ink-primary">
                Clear roles without confusion.
              </h2>
              <p className="mt-2 text-[14px] ink-muted">
                Everyone sees only what they need to do their job—managers also complete assigned tasks and can never skip your approval.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {ROLE_COLUMNS.map((role) => (
                <div
                  key={role.name}
                  className="rounded-xl surface-bg border line-border p-6 flex flex-col"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[16px] font-semibold tracking-[-0.015em] ink-primary">
                      {role.name}
                    </h3>
                    <span className="font-mono text-[10.5px] px-2 py-0.5 rounded subtle-bg border line-border ink-muted">
                      {role.tag}
                    </span>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed ink-muted min-h-[44px]">
                    {role.summary}
                  </p>

                  <ul className="mt-5 pt-4 border-t line-border space-y-2.5 flex-1">
                    {role.items.map((item) => (
                      <li key={item.label} className="flex items-start gap-2.5 text-[13px]">
                        <span
                          className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
                            item.allowed
                              ? 'bg-[#16A34A]/12 text-[#16A34A] dark:bg-[#4ADE80]/15 dark:text-[#4ADE80]'
                              : 'subtle-bg ink-muted'
                          }`}
                        >
                          {item.allowed ? (
                            <Check className="w-2.5 h-2.5" />
                          ) : (
                            <Minus className="w-2.5 h-2.5" />
                          )}
                        </span>
                        <span className={item.allowed ? 'ink-primary' : 'ink-muted'}>
                          {item.label}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. View Modes Preview (List | Visual Map) */}
        <section id="views" className="border-b line-border surface-bg">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 py-14 sm:py-18">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-7">
              <div className="max-w-xl">
                <p className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase ink-muted">
                  TWO WAYS TO VIEW YOUR TEAM
                </p>
                <h2 className="mt-2 text-[clamp(1.5rem,2.6vw,2rem)] font-semibold tracking-[-0.025em] ink-primary">
                  Switch between List and Visual Map.
                </h2>
                <p className="mt-2 text-[14px] ink-muted">
                  Keep a simple grouped list for daily speed, or flip to a clean top-down chart to see your whole company structure at a glance.
                </p>
              </div>

              <div className="inline-flex items-center p-1 rounded-lg subtle-bg border line-border self-start shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewMode('list')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12.5px] font-medium transition-colors ${
                    previewMode === 'list'
                      ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'ink-muted hover:text-[var(--text-primary)]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>List</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('map')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12.5px] font-medium transition-colors ${
                    previewMode === 'map'
                      ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'ink-muted hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Network className="w-3.5 h-3.5" />
                  <span>Visual Map</span>
                </button>
              </div>
            </div>

            <div className="rounded-xl canvas-bg border line-border overflow-hidden">
              {previewMode === 'list' ? (
                <div className="divide-y line-border">
                  {[
                    {
                      name: 'Elena Chen',
                      role: 'Manager',
                      code: 'MGR-201',
                      open: '3 open',
                      img: GENERATED_AVATARS.managerFemale,
                    },
                    {
                      name: 'Jonas Weber',
                      role: 'Manager',
                      code: 'MGR-204',
                      open: '2 open',
                      img: GENERATED_AVATARS.managerMale,
                    },
                    {
                      name: 'Amara Osei',
                      role: 'Employee',
                      code: 'EMP-104',
                      open: '1 open',
                      img: GENERATED_AVATARS.employee,
                    },
                  ].map((person) => (
                    <div
                      key={person.code}
                      className="px-5 py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarCircle src={person.img} name={person.name} size="sm" />
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium ink-primary truncate">
                            {person.name}
                          </p>
                          <p className="text-[12px] ink-muted">
                            {person.role} ·{' '}
                            <span className="font-mono text-[11px]">{person.code}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-[11.5px] ink-muted tabular-nums">
                          {person.open}
                        </span>
                        <span className="hidden sm:inline-block px-2.5 py-1 rounded-md border line-border surface-bg text-[11.5px] font-medium ink-primary">
                          Message
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-7 sm:p-9 flex flex-col items-center">
                  {/* Owner Node */}
                  <div className="px-4 py-3 rounded-lg surface-bg border line-border flex items-center gap-3 w-[220px]">
                    <AvatarCircle
                      src={GENERATED_AVATARS.owner}
                      name="You (Owner)"
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold ink-primary truncate">You</p>
                      <p className="font-mono text-[10.5px] ink-muted">Owner · OWN-001</p>
                    </div>
                  </div>

                  {/* Connector */}
                  <div className="w-px h-6 bg-[var(--border-line)]" aria-hidden="true" />
                  <div className="w-64 sm:w-80 h-px bg-[var(--border-line)]" aria-hidden="true" />

                  {/* Managers Row */}
                  <div className="flex flex-wrap justify-center gap-4 pt-4">
                    {[
                      {
                        name: 'Elena Chen',
                        code: 'MGR-201',
                        img: GENERATED_AVATARS.managerFemale,
                      },
                      {
                        name: 'Jonas Weber',
                        code: 'MGR-204',
                        img: GENERATED_AVATARS.managerMale,
                      },
                    ].map((mgr) => (
                      <div
                        key={mgr.code}
                        className="px-3.5 py-2.5 rounded-lg surface-bg border line-border flex items-center gap-2.5 w-[190px]"
                      >
                        <AvatarCircle src={mgr.img} name={mgr.name} size="xs" />
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium ink-primary truncate">
                            {mgr.name}
                          </p>
                          <p className="font-mono text-[10px] ink-muted">{mgr.code}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Connector to Employees */}
                  <div className="w-px h-6 bg-[var(--border-line)]" aria-hidden="true" />

                  {/* Employees Row */}
                  <div className="flex flex-wrap justify-center gap-3">
                    {[
                      { name: 'Amara Osei', code: 'EMP-104', img: GENERATED_AVATARS.employee },
                      { name: 'Omar Khan', code: 'EMP-108', img: undefined },
                      { name: 'Nadia Patel', code: 'EMP-112', img: undefined },
                    ].map((emp) => (
                      <div
                        key={emp.code}
                        className="px-3 py-2 rounded-lg surface-bg border line-border flex items-center gap-2.5 w-[168px]"
                      >
                        <AvatarCircle src={emp.img} name={emp.name} size="xs" />
                        <div className="min-w-0">
                          <p className="text-[12px] font-medium ink-primary truncate">
                            {emp.name}
                          </p>
                          <p className="font-mono text-[10px] ink-muted">{emp.code}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 5. Closing CTA Band */}
        <section className="canvas-bg">
          <div className="max-w-6xl mx-auto px-5 sm:px-6 py-14 sm:py-16 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="text-[clamp(1.5rem,2.8vw,2.1rem)] font-semibold tracking-[-0.028em] leading-tight ink-primary">
                Start managing your team calmly today.
              </h2>
              <p className="mt-1.5 text-[14.5px] ink-muted max-w-lg">
                Sign in with Google to set up your business workspace or accept an employee invite link.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={authLoading}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md btn-primary text-[14px] font-medium whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <span>
                {authLoading
                  ? 'Connecting...'
                  : pendingInviteCode
                    ? 'Accept invite with Google'
                    : 'Continue with Google'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t line-border surface-bg py-5">
        <div className="max-w-6xl mx-auto px-5 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] ink-muted">
          <span className="font-medium ink-primary">Meridian</span>
          <span>Simple team &amp; task management</span>
        </div>
      </footer>
    </div>
  );
}
