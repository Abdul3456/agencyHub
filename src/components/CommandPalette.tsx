import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckSquare,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import type { Member, Task, WorkspaceTab } from '../types/meridian';

interface CommandPaletteProps {
  open: boolean;
  isDark: boolean;
  isOwner: boolean;
  members: Member[];
  tasks: Task[];
  onClose: () => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onSelectTask: (task: Task) => void;
  onSelectMember: (member: Member) => void;
  onNewTask: () => void;
  onToggleTheme: () => void;
}

export function CommandPalette({
  open,
  isDark,
  isOwner,
  members,
  tasks,
  onClose,
  onNavigate,
  onSelectTask,
  onSelectMember,
  onNewTask,
  onToggleTheme,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const navItems = useMemo(() => {
    const base: { id: WorkspaceTab; label: string; icon: typeof LayoutDashboard }[] = [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'team', label: 'Team', icon: Users },
      { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    ];
    if (isOwner) base.push({ id: 'approvals', label: 'Approvals', icon: ShieldCheck });
    base.push({ id: 'messages', label: 'Messages', icon: MessageSquare });
    if (isOwner) base.push({ id: 'reports', label: 'Reports', icon: BarChart3 });
    base.push({ id: 'settings', label: 'Settings', icon: Settings });
    return base;
  }, [isOwner]);

  const q = query.trim().toLowerCase();
  const matchedNav = navItems.filter((n) => !q || n.label.toLowerCase().includes(q));
  const matchedTasks = q
    ? tasks
        .filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.taskCode.toLowerCase().includes(q),
        )
        .slice(0, 5)
    : tasks.slice(0, 4);
  const matchedMembers = q
    ? members
        .filter(
          (m) =>
            m.displayName.toLowerCase().includes(q) ||
            m.employeeCode.toLowerCase().includes(q) ||
            m.email.toLowerCase().includes(q),
        )
        .slice(0, 5)
    : [];

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/35 flex items-start justify-center pt-[14vh] px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-xl surface-bg border line-border shadow-[0_24px_64px_rgba(0,0,0,0.18)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 h-12 border-b line-border">
          <Search className="w-4 h-4 ink-muted shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks, team members, or jump to view..."
            className="flex-1 bg-transparent text-[14px] ink-primary placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="font-mono text-[10px] ink-muted px-1.5 py-0.5 rounded border line-border">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3">
          {/* Quick Actions */}
          <div>
            <p className="px-2.5 py-1 text-[11px] font-medium ink-muted">Actions</p>
            {isOwner && (
              <button
                type="button"
                onClick={() => {
                  onNewTask();
                  onClose();
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] ink-primary hover:bg-[var(--bg-subtle)] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Plus className="w-4 h-4 ink-muted" />
                  <span>Assign new task</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 ink-muted" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onToggleTheme();
                onClose();
              }}
              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] ink-primary hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <span className="flex items-center gap-2.5">
                {isDark ? <Sun className="w-4 h-4 ink-muted" /> : <Moon className="w-4 h-4 ink-muted" />}
                <span>Switch to {isDark ? 'Light' : 'Dark'} mode</span>
              </span>
            </button>
          </div>

          {/* Navigation */}
          {matchedNav.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-medium ink-muted">Navigation</p>
              {matchedNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] ink-primary hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <Icon className="w-4 h-4 ink-muted" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Tasks */}
          {matchedTasks.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-medium ink-muted">Tasks</p>
              {matchedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onSelectTask(t);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-[13px] ink-primary hover:bg-[var(--bg-subtle)] transition-colors text-left"
                >
                  <span className="truncate">{t.title}</span>
                  <span className="font-mono text-[11px] ink-muted tabular-nums shrink-0">{t.taskCode}</span>
                </button>
              ))}
            </div>
          )}

          {/* Members */}
          {matchedMembers.length > 0 && (
            <div>
              <p className="px-2.5 py-1 text-[11px] font-medium ink-muted">Team</p>
              {matchedMembers.map((m) => (
                <button
                  key={m.uid}
                  type="button"
                  onClick={() => {
                    onSelectMember(m);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-[13px] ink-primary hover:bg-[var(--bg-subtle)] transition-colors text-left"
                >
                  <span className="truncate">{m.displayName}</span>
                  <span className="font-mono text-[11px] ink-muted tabular-nums shrink-0">{m.employeeCode}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
