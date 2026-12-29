import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Link2,
  List,
  MessageSquare,
  Network,
  Plus,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { sendDirectMessage } from '../lib/workspaceService';
import { formatShortDate, isTaskOverdue, roleLabel, statusLabel } from '../lib/utils';
import type { Business, Member, Task, ToastMessage, UserRole } from '../types/meridian';

interface TeamViewProps {
  business: Business;
  members: Member[];
  tasks: Task[];
  currentMember: Member;
  initialSelectedUid?: string | null;
  onAddMember: (payload: {
    displayName: string;
    email: string;
    role: 'manager' | 'employee';
    title: string;
    salary?: number;
  }) => Promise<void>;
  onRemoveMember: (member: Member) => Promise<void>;
  onUpdateMemberMeta: (
    target: Member,
    updates: Partial<Pick<Member, 'salary' | 'rating' | 'role'>>,
  ) => Promise<void>;
  onQuickAssignTask: (member: Member) => void;
  onOpenMessage: (member: Member) => void;
  onSelectTask: (task: Task) => void;
  onCopyInvite: () => void;
  onCopyInviteLink: () => void;
  onToast: (msg: Omit<ToastMessage, 'id'>) => void;
}

export function TeamView({
  business,
  members,
  tasks,
  currentMember,
  initialSelectedUid,
  onAddMember,
  onRemoveMember,
  onUpdateMemberMeta,
  onQuickAssignTask,
  onOpenMessage,
  onSelectTask,
  onCopyInvite,
  onCopyInviteLink,
  onToast,
}: TeamViewProps) {
  const isOwner = currentMember.role === 'owner';

  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'manager' | 'employee'>('all');
  const [selectedUid, setSelectedUid] = useState<string | null>(initialSelectedUid || null);

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'manager' | 'employee'>('employee');
  const [newTitle, setNewTitle] = useState('');
  const [newSalary, setNewSalary] = useState('');
  const [adding, setAdding] = useState(false);

  const [confirmRemove, setConfirmRemove] = useState<Member | null>(null);
  const [removing, setRemoving] = useState(false);

  const [dmDraft, setDmDraft] = useState('');
  const [dmSending, setDmSending] = useState(false);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status !== 'removed'),
    [members],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeMembers.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.employeeCode.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q)
      );
    });
  }, [activeMembers, roleFilter, search]);

  const ownerNodes = filtered.filter((m) => m.role === 'owner');
  const managerNodes = filtered.filter((m) => m.role === 'manager');
  const managers = filtered.filter((m) => m.role === 'manager' || m.role === 'owner');
  const employees = filtered.filter((m) => m.role === 'employee');

  const allOwners = activeMembers.filter((m) => m.role === 'owner');
  const allManagers = activeMembers.filter((m) => m.role === 'manager');
  const allEmployees = activeMembers.filter((m) => m.role === 'employee');

  const selectedMember = useMemo(
    () => activeMembers.find((m) => m.uid === selectedUid) || null,
    [activeMembers, selectedUid],
  );

  function memberTaskMetrics(member: Member) {
    const mTasks = tasks.filter(
      (t) =>
        t.status !== 'pending_owner_approval' &&
        t.status !== 'rejected' &&
        (t.assignedToUids?.includes(member.uid) || (t.broadcastAll && member.role === 'employee')),
    );
    const open = mTasks.filter((t) => ['todo', 'in_progress', 'in_review', 'overdue'].includes(t.status));
    const overdue = open.filter((t) => isTaskOverdue(t) || t.status === 'overdue');
    const proofs = mTasks.flatMap((t) => (t.proofOfWork || []).map((p) => ({ ...p, taskCode: t.taskCode })));
    return { all: mTasks, open, overdue, proofs };
  }

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    setAdding(true);
    try {
      await onAddMember({
        displayName: newName,
        email: newEmail,
        role: newRole,
        title: newTitle || (newRole === 'manager' ? 'Team Manager' : 'Team Member'),
        salary: newSalary ? Number(newSalary) : 0,
      });
      setNewName('');
      setNewEmail('');
      setNewTitle('');
      setNewSalary('');
      setAddOpen(false);
    } finally {
      setAdding(false);
    }
  }

  async function handleConfirmRemove() {
    if (!confirmRemove) return;
    setRemoving(true);
    try {
      await onRemoveMember(confirmRemove);
      if (selectedUid === confirmRemove.uid) setSelectedUid(null);
      setConfirmRemove(null);
    } finally {
      setRemoving(false);
    }
  }

  async function handleQuickDm(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMember || !dmDraft.trim() || selectedMember.uid === currentMember.uid) return;
    setDmSending(true);
    try {
      await sendDirectMessage(business.id, currentMember, selectedMember.uid, dmDraft.trim());
      setDmDraft('');
      onToast({
        title: `Message sent to ${selectedMember.displayName}`,
        tone: 'success',
      });
    } finally {
      setDmSending(false);
    }
  }

  function renderGroup(label: string, group: Member[]) {
    if (group.length === 0) return null;
    return (
      <div>
        <div className="px-4 py-2 border-b line-border subtle-bg flex items-center justify-between text-[11px] font-medium ink-muted">
          <span>{label}</span>
          <span className="font-mono tabular-nums">{group.length}</span>
        </div>
        <div className="divide-y line-border">
          {group.map((member) => {
            const metrics = memberTaskMetrics(member);
            const isSelected = selectedUid === member.uid;
            return (
              <div
                key={member.uid}
                onClick={() => setSelectedUid(member.uid)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedUid(member.uid);
                }}
                className={`px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                  isSelected ? 'subtle-bg' : 'hover:bg-[var(--bg-subtle)]/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <AvatarCircle src={member.photoURL} name={member.displayName} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium truncate">{member.displayName}</span>
                      <span className="font-mono text-[11px] ink-muted tabular-nums hidden sm:inline">
                        {member.employeeCode}
                      </span>
                    </div>
                    <p className="text-[12px] ink-muted truncate">
                      {roleLabel(member.role)} · {member.title}
                    </p>
                  </div>
                </div>

                {/* Open / Overdue counts */}
                <div className="hidden md:flex items-center gap-4 text-[12px] font-mono tabular-nums shrink-0">
                  <span className="ink-muted w-14 text-right">{metrics.open.length} open</span>
                  <span
                    className={`w-16 text-right ${
                      metrics.overdue.length > 0
                        ? 'text-[#DC2626] dark:text-[#F87171] font-medium'
                        : 'ink-muted'
                    }`}
                  >
                    {metrics.overdue.length} late
                  </span>
                </div>

                {/* Inline Actions */}
                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isOwner && member.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => onQuickAssignTask(member)}
                      title={`Assign task to ${member.displayName}`}
                      className="px-2 py-1 rounded-md btn-secondary text-[11px] font-medium hidden sm:inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> Task
                    </button>
                  )}
                  {isOwner && member.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateMemberMeta(member, {
                          role: member.role === 'employee' ? 'manager' : 'employee',
                        })
                      }
                      title={
                        member.role === 'employee'
                          ? `Promote ${member.displayName} to Manager`
                          : `Demote ${member.displayName} to Employee`
                      }
                      className="px-2 py-1 rounded-md btn-secondary text-[11px] font-medium hidden md:inline-flex items-center gap-1"
                    >
                      {member.role === 'employee' ? (
                        <>
                          <ArrowUp className="w-3 h-3 text-[#16A34A] dark:text-[#4ADE80]" />
                          <span>Promote</span>
                        </>
                      ) : (
                        <>
                          <ArrowDown className="w-3 h-3 ink-muted" />
                          <span>Demote</span>
                        </>
                      )}
                    </button>
                  )}
                  {member.uid !== currentMember.uid && (
                    <button
                      type="button"
                      onClick={() => onOpenMessage(member)}
                      title={`Message ${member.displayName}`}
                      className="p-1.5 rounded-md ink-muted hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {isOwner && member.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(member)}
                      title={`Remove ${member.displayName}`}
                      className="p-1.5 rounded-md ink-muted hover:text-[#DC2626] dark:hover:text-[#F87171] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const selectedMetrics = selectedMember ? memberTaskMetrics(selectedMember) : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.025em]">Team</h1>
          <p className="text-[13px] ink-muted mt-0.5 font-mono tabular-nums">
            {activeMembers.length} members · Invite code: {business.inviteCode}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isOwner && (
            <button
              type="button"
              onClick={onCopyInviteLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-secondary text-[12px] font-medium"
            >
              <Link2 className="w-3.5 h-3.5 ink-muted" />
              <span>Copy invite link</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCopyInvite}
            title="Copy invite code token"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-secondary text-[12px] font-mono tabular-nums"
          >
            <Copy className="w-3.5 h-3.5 ink-muted" />
            <span>{business.inviteCode}</span>
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-primary text-[12px] font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add member</span>
            </button>
          )}
        </div>
      </div>

      {/* View Switcher + Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Segmented List | Visual Map switcher */}
          <div className="inline-flex items-center p-0.5 rounded-md subtle-bg border line-border shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] font-medium transition-colors ${
                viewMode === 'list'
                  ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'ink-muted hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-[12px] font-medium transition-colors ${
                viewMode === 'map'
                  ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'ink-muted hover:text-[var(--text-primary)]'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              <span>Visual Map</span>
            </button>
          </div>

          {viewMode === 'list' && (
            <div className="relative flex-1 min-w-[200px] sm:w-64">
              <Search className="w-3.5 h-3.5 ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter name or EMP-ID..."
                className="w-full pl-9 pr-3 py-1.5 rounded-md ui-input text-[13px]"
              />
            </div>
          )}
        </div>

        {viewMode === 'list' && (
          <div className="inline-flex items-center p-0.5 rounded-md subtle-bg border line-border self-start">
            {(['all', 'manager', 'employee'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1 rounded text-[12px] font-medium transition-colors ${
                  roleFilter === r
                    ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                    : 'ink-muted hover:text-[var(--text-primary)]'
                }`}
              >
                {r === 'all' ? 'All' : r === 'manager' ? 'Managers' : 'Employees'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Master-Detail Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: List OR Visual Hierarchy Map */}
        <div
          className={`${
            selectedMember ? 'lg:col-span-7' : 'lg:col-span-12'
          } rounded-lg surface-bg border line-border overflow-hidden`}
        >
          {viewMode === 'list' ? (
            filtered.length === 0 ? (
              <div className="p-10 text-center text-[13px] ink-muted">
                No team members match this filter.
              </div>
            ) : (
              <>
                {renderGroup('Leadership & Managers', managers)}
                {renderGroup('Employees', employees)}
              </>
            )
          ) : (
            /* Clean Static Hierarchical Visual Map (No Orbit) */
            <div className="p-6 sm:p-8 overflow-x-auto">
              <div className="flex flex-col items-center min-w-[300px]">
                {/* Tier 1: Owner */}
                <p className="font-mono text-[10px] uppercase tracking-wider ink-muted mb-2.5">
                  Owner
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {(ownerNodes.length > 0 ? ownerNodes : allOwners).map((m) => {
                    const metrics = memberTaskMetrics(m);
                    const isSelected = selectedUid === m.uid;
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        onClick={() => setSelectedUid(m.uid)}
                        className={`w-[220px] px-4 py-3.5 rounded-lg border text-left transition-colors ${
                          isSelected
                            ? 'border-[var(--text-primary)] subtle-bg'
                            : 'line-border surface-bg hover:border-[var(--text-muted)]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <AvatarCircle src={m.photoURL} name={m.displayName} size="sm" />
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold truncate">{m.displayName}</p>
                            <p className="font-mono text-[10px] ink-muted tabular-nums">
                              {roleLabel(m.role)} · {m.employeeCode}
                            </p>
                          </div>
                        </div>
                        <div className="mt-2.5 pt-2 border-t line-border flex items-center justify-between text-[11px] font-mono ink-muted tabular-nums">
                          <span>{business.name}</span>
                          <span>{metrics.open.length} open</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Vertical Connector Owner -> Managers / Employees */}
                {(allManagers.length > 0 || allEmployees.length > 0) && (
                  <div className="w-px h-7 bg-[var(--border-line)]" aria-hidden="true" />
                )}

                {/* Tier 2: Managers */}
                {allManagers.length > 0 && (
                  <>
                    <div className="w-full max-w-3xl flex flex-col items-center">
                      {allManagers.length > 1 && (
                        <div
                          className="w-[72%] h-px bg-[var(--border-line)]"
                          aria-hidden="true"
                        />
                      )}
                      <p className="font-mono text-[10px] uppercase tracking-wider ink-muted mt-2 mb-2.5">
                        Managers ({managerNodes.length > 0 ? managerNodes.length : allManagers.length})
                      </p>
                      <div className="flex flex-wrap justify-center gap-3 w-full">
                        {allManagers.map((m) => {
                          const metrics = memberTaskMetrics(m);
                          const isSelected = selectedUid === m.uid;
                          return (
                            <div key={m.uid} className="flex flex-col items-center">
                              {allManagers.length > 1 && (
                                <div
                                  className="w-px h-3 bg-[var(--border-line)] -mt-2.5 mb-2.5 hidden sm:block"
                                  aria-hidden="true"
                                />
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedUid(m.uid)}
                                className={`w-[205px] px-3.5 py-3 rounded-lg border text-left transition-colors ${
                                  isSelected
                                    ? 'border-[var(--text-primary)] subtle-bg'
                                    : 'line-border surface-bg hover:border-[var(--text-muted)]'
                                }`}
                              >
                                <div className="flex items-center gap-2.5">
                                  <AvatarCircle src={m.photoURL} name={m.displayName} size="sm" />
                                  <div className="min-w-0">
                                    <p className="text-[13px] font-medium truncate">{m.displayName}</p>
                                    <p className="font-mono text-[10px] ink-muted tabular-nums">
                                      {m.employeeCode}
                                    </p>
                                  </div>
                                </div>
                                <div className="mt-2 pt-2 border-t line-border flex items-center justify-between text-[11px] font-mono tabular-nums">
                                  <span className="ink-muted">{metrics.open.length} open</span>
                                  <span
                                    className={
                                      metrics.overdue.length > 0
                                        ? 'text-[#DC2626] dark:text-[#F87171]'
                                        : 'text-[#16A34A] dark:text-[#4ADE80]'
                                    }
                                  >
                                    {metrics.overdue.length > 0
                                      ? `${metrics.overdue.length} late`
                                      : 'On track'}
                                  </span>
                                </div>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {allEmployees.length > 0 && (
                      <div className="w-px h-7 bg-[var(--border-line)]" aria-hidden="true" />
                    )}
                  </>
                )}

                {/* Tier 3: Employees */}
                <div className="w-full max-w-4xl flex flex-col items-center">
                  {allEmployees.length > 1 && (
                    <div
                      className="w-[82%] h-px bg-[var(--border-line)]"
                      aria-hidden="true"
                    />
                  )}
                  <p className="font-mono text-[10px] uppercase tracking-wider ink-muted mt-2 mb-2.5">
                    Employees ({allEmployees.length})
                  </p>
                  {allEmployees.length === 0 ? (
                    <div className="px-5 py-4 rounded-lg border border-dashed line-border text-center text-[12px] ink-muted max-w-sm">
                      Share your Employee Invite Link to add team members here.
                    </div>
                  ) : (
                    <div
                      className={`grid gap-3 w-full ${
                        selectedMember
                          ? 'grid-cols-1 sm:grid-cols-2'
                          : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4'
                      }`}
                    >
                      {allEmployees.map((m) => {
                        const metrics = memberTaskMetrics(m);
                        const isSelected = selectedUid === m.uid;
                        return (
                          <button
                            key={m.uid}
                            type="button"
                            onClick={() => setSelectedUid(m.uid)}
                            className={`px-3.5 py-3 rounded-lg border text-left transition-colors ${
                              isSelected
                                ? 'border-[var(--text-primary)] subtle-bg'
                                : 'line-border surface-bg hover:border-[var(--text-muted)]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <AvatarCircle src={m.photoURL} name={m.displayName} size="xs" />
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-medium truncate">{m.displayName}</p>
                                <p className="font-mono text-[10px] ink-muted tabular-nums">
                                  {m.employeeCode}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2 pt-2 border-t line-border flex items-center justify-between text-[10.5px] font-mono tabular-nums">
                              <span className="ink-muted">{metrics.open.length} open</span>
                              <span
                                className={
                                  metrics.overdue.length > 0
                                    ? 'text-[#DC2626] dark:text-[#F87171]'
                                    : 'ink-muted'
                                }
                              >
                                {metrics.overdue.length > 0
                                  ? `${metrics.overdue.length} late`
                                  : 'Clear'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Inspector Panel */}
        {selectedMember && selectedMetrics && (
          <aside className="lg:col-span-5 rounded-lg surface-bg border line-border overflow-hidden sticky top-[72px]">
            <div className="p-5 border-b line-border flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarCircle src={selectedMember.photoURL} name={selectedMember.displayName} size="lg" />
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold truncate">{selectedMember.displayName}</h2>
                  <p className="text-[12px] ink-muted truncate">
                    {roleLabel(selectedMember.role)} · {selectedMember.title}
                  </p>
                  <p className="font-mono text-[11px] ink-muted tabular-nums mt-0.5">
                    {selectedMember.employeeCode} · {selectedMember.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUid(null)}
                aria-label="Close inspector"
                className="p-1 rounded-md ink-muted hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Owner-only Rating */}
              {isOwner && selectedMember.role !== 'owner' && (
                <div>
                  <p className="text-[12px] font-medium ink-muted mb-2">Performance rating</p>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void onUpdateMemberMeta(selectedMember, { rating: s })}
                        aria-label={`Rate ${s} stars`}
                        className="p-0.5"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            s <= (selectedMember.rating || 0)
                              ? 'fill-[#D97706] text-[#D97706] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                              : 'text-[var(--border-line)]'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-2 font-mono text-[11px] ink-muted tabular-nums">
                      {selectedMember.rating || 0}/5
                    </span>
                  </div>
                </div>
              )}

              {/* Active Tasks */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[12px] font-medium ink-muted">
                    Active tasks ({selectedMetrics.open.length})
                  </p>
                  {isOwner && selectedMember.role !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => onQuickAssignTask(selectedMember)}
                      className="text-[11px] font-medium ink-primary hover:underline"
                    >
                      + Assign task
                    </button>
                  )}
                </div>
                {selectedMetrics.open.length === 0 ? (
                  <p className="text-[12px] ink-muted">No open tasks assigned.</p>
                ) : (
                  <div className="divide-y line-border border line-border rounded-md overflow-hidden">
                    {selectedMetrics.open.slice(0, 5).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onSelectTask(t)}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-subtle)] transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[10px] ink-muted mr-1.5">{t.taskCode}</span>
                          <span className="text-[12px] font-medium truncate">{t.title}</span>
                        </div>
                        <span className="font-mono text-[10px] ink-muted shrink-0 tabular-nums">
                          {isTaskOverdue(t) ? 'Late' : formatShortDate(t.deadline) || statusLabel(t.status)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Proof Submissions */}
              <div>
                <p className="text-[12px] font-medium ink-muted mb-2">
                  Proof submissions ({selectedMetrics.proofs.length})
                </p>
                {selectedMetrics.proofs.length === 0 ? (
                  <p className="text-[12px] ink-muted">No proof-of-work submitted yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {selectedMetrics.proofs.slice(0, 4).map((p) => (
                      <a
                        key={p.id}
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between px-3 py-2 rounded-md border line-border text-[12px] hover:bg-[var(--bg-subtle)] transition-colors"
                      >
                        <span className="truncate font-medium">{p.name}</span>
                        <span className="font-mono text-[10px] ink-muted shrink-0">{p.taskCode}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {/* Quick DM Box */}
              {selectedMember.uid !== currentMember.uid && (
                <div className="pt-3 border-t line-border">
                  <p className="text-[12px] font-medium ink-muted mb-2">Quick direct message</p>
                  <form onSubmit={handleQuickDm} className="flex items-center gap-2">
                    <input
                      value={dmDraft}
                      onChange={(e) => setDmDraft(e.target.value)}
                      placeholder={`Message ${selectedMember.displayName.split(' ')[0]}...`}
                      className="flex-1 px-3 py-1.5 rounded-md ui-input text-[12px]"
                    />
                    <button
                      type="submit"
                      disabled={!dmDraft.trim() || dmSending}
                      aria-label="Send direct message"
                      className="px-2.5 py-1.5 rounded-md btn-primary flex items-center justify-center"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              )}

              {isOwner && selectedMember.role !== 'owner' && (
                <div className="pt-3 border-t line-border space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateMemberMeta(selectedMember, {
                        role: selectedMember.role === 'employee' ? 'manager' : 'employee',
                      })
                    }
                    className="w-full py-2 rounded-md btn-secondary text-[12px] font-medium inline-flex items-center justify-center gap-1.5"
                  >
                    {selectedMember.role === 'employee' ? (
                      <>
                        <ArrowUp className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                        <span>Promote to Manager</span>
                      </>
                    ) : (
                      <>
                        <ArrowDown className="w-3.5 h-3.5 ink-muted" />
                        <span>Demote to Employee</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(selectedMember)}
                    className="w-full py-2 rounded-md btn-secondary text-[12px] font-medium text-[#DC2626] dark:text-[#F87171]"
                  >
                    Remove {selectedMember.role === 'manager' ? 'Manager' : 'Employee'}
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Add Member Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setAddOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl surface-bg border line-border p-6 shadow-xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[16px] font-semibold">Add team member</h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close"
                className="p-1 rounded ink-muted hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-3.5">
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1">Full name</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Elena Chen"
                  className="w-full px-3 py-2 rounded-md ui-input text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1">Email</label>
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="elena@company.com"
                  className="w-full px-3 py-2 rounded-md ui-input text-[13px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['manager', 'employee'] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setNewRole(role as 'manager' | 'employee')}
                    className={`py-2 rounded-md border text-[13px] font-medium transition-colors ${
                      newRole === role
                        ? 'border-[var(--text-primary)] subtle-bg ink-primary'
                        : 'line-border ink-muted'
                    }`}
                  >
                    {roleLabel(role)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium ink-muted mb-1">Title</label>
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={newRole === 'manager' ? 'Operations Lead' : 'Designer'}
                    className="w-full px-3 py-2 rounded-md ui-input text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium ink-muted mb-1">Salary / mo (opt)</label>
                  <input
                    type="number"
                    min="0"
                    value={newSalary}
                    onChange={(e) => setNewSalary(e.target.value)}
                    placeholder="4500"
                    className="w-full px-3 py-2 rounded-md ui-input font-mono text-[13px] tabular-nums"
                  />
                </div>
              </div>
              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-3.5 py-2 rounded-md btn-secondary text-[13px] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="px-4 py-2 rounded-md btn-primary text-[13px] font-medium"
                >
                  {adding ? 'Adding...' : 'Add member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Removal Modal */}
      {confirmRemove && (
        <div
          className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4"
          onClick={() => setConfirmRemove(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl surface-bg border line-border p-6 shadow-xl"
          >
            <h3 className="text-[16px] font-semibold">Remove {confirmRemove.displayName}?</h3>
            <p className="mt-2 text-[13px] ink-muted leading-relaxed">
              This removes <span className="font-mono ink-primary">{confirmRemove.employeeCode}</span> from {business.name} immediately and records the action in Activity Logs.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="px-3.5 py-1.5 rounded-md btn-secondary text-[13px] font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={handleConfirmRemove}
                className="px-3.5 py-1.5 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[13px] font-medium disabled:opacity-50"
              >
                {removing ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
