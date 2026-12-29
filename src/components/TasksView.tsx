import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Search,
  Send,
  Star,
  X,
} from 'lucide-react';
import {
  formatShortDate,
  formatTimestamp,
  isOversightTask,
  isTaskDueToday,
  isTaskOverdue,
  isTaskVisibleToMember,
  statusLabel,
} from '../lib/utils';
import { AvatarCircle } from './AvatarCircle';
import type { Member, ReassignRequest, Task, TaskStatus } from '../types/meridian';

interface TasksViewProps {
  tasks: Task[];
  reassignRequests: ReassignRequest[];
  members: Member[];
  currentMember: Member;
  onOpenNewTask: () => void;
  onSelectTask: (task: Task) => void;
  onManagerAssign: (payload: { taskCode: string; employeeCode: string; note: string }) => Promise<void>;
  onRequestReassign: (payload: {
    sourceTask: Task;
    fromUid: string | null;
    fromEmpCode: string | null;
    fromName: string;
    toEmpCode: string;
    reason: string;
  }) => Promise<void>;
  onCopyCode: (code: string) => void;
}

const BOARD_COLUMNS: { id: TaskStatus | 'open'; title: string; statuses: TaskStatus[] }[] = [
  { id: 'pending', title: 'Assigned', statuses: ['todo', 'pending'] },
  { id: 'in_progress', title: 'In Progress', statuses: ['in_progress', 'overdue'] },
  { id: 'in_review', title: 'In Review', statuses: ['review', 'in_review'] },
  { id: 'completed', title: 'Completed', statuses: ['completed'] },
];

export function TasksView({
  tasks,
  reassignRequests,
  members,
  currentMember,
  onOpenNewTask,
  onSelectTask,
  onManagerAssign,
  onRequestReassign,
  onCopyCode,
}: TasksViewProps) {
  const isOwner = currentMember.role === 'owner';
  const isManager = currentMember.role === 'manager';

  const [managerScope, setManagerScope] = useState<'my_tasks' | 'oversight'>('oversight');
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'today' | 'pending' | 'in_review' | 'completed' | 'overdue'>('all');

  // Manager Task ID delegation state (collapsible)
  const [delegateOpen, setDelegateOpen] = useState(false);
  const [taskCodeInput, setTaskCodeInput] = useState('');
  const [empCodeInput, setEmpCodeInput] = useState('');
  const [managerNote, setManagerNote] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');

  // Manager Approval-Gated Reassign Modal state
  const [reassignTarget, setReassignTarget] = useState<Task | null>(null);
  const [proposedEmpCode, setProposedEmpCode] = useState('');
  const [reassignNote, setReassignNote] = useState('');
  const [reassignSubmitting, setReassignSubmitting] = useState(false);
  const [reassignError, setReassignError] = useState('');

  const memberByUid = useMemo(() => {
    const map = new Map<string, Member>();
    members.forEach((m) => map.set(m.uid, m));
    return map;
  }, [members]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status !== 'removed' && m.role !== 'owner'),
    [members],
  );

  // Tasks strictly assigned to the current user (or all non-request tasks for Owner)
  const myVisibleTasks = useMemo(
    () => tasks.filter((t) => isTaskVisibleToMember(t, currentMember)),
    [tasks, currentMember],
  );

  // Mandatory Manager Oversight Feed: EVERY task created by the Owner
  const oversightTasks = useMemo(
    () => tasks.filter((t) => isOversightTask(t)),
    [tasks],
  );

  // Map of taskId that currently has a pending reassignRequest in businesses/{businessId}/reassignRequests
  const pendingReassignTaskIds = useMemo(() => {
    const set = new Set<string>();
    reassignRequests.forEach((r) => {
      if (r.status === 'pending' && r.taskId) {
        set.add(r.taskId);
      }
    });
    return set;
  }, [reassignRequests]);

  const isOversightMode = isManager && managerScope === 'oversight';
  const baseTasks = isOversightMode ? oversightTasks : myVisibleTasks;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseTasks.filter((t) => {
      if (filter === 'today' && !isTaskDueToday(t)) return false;
      if (filter === 'pending' && !['todo', 'pending', 'in_progress'].includes(t.status)) return false;
      if (filter === 'in_review' && t.status !== 'in_review' && t.status !== 'review') return false;
      if (filter === 'completed' && t.status !== 'completed') return false;
      if (filter === 'overdue' && !isTaskOverdue(t) && t.status !== 'overdue') return false;
      if (!q) return true;
      const inboxCodeMatch = (t.assignedToEmpCode || '').toLowerCase().includes(q);
      const codeMatch = (t.assignedToEmployeeCodes || []).some((c) => c.toLowerCase().includes(q));
      const nameMatch = (t.assignedToNames || []).some((n) => n.toLowerCase().includes(q));
      const uidMemberName = t.assignedToUid ? (memberByUid.get(t.assignedToUid)?.displayName || '').toLowerCase().includes(q) : false;
      return (
        t.title.toLowerCase().includes(q) ||
        t.taskCode.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        inboxCodeMatch ||
        codeMatch ||
        nameMatch ||
        uidMemberName
      );
    });
  }, [baseTasks, filter, search, memberByUid]);

  const myRequests = useMemo(
    () => tasks.filter((t) => t.createdByUid === currentMember.uid && t.assignmentType !== 'owner_direct'),
    [tasks, currentMember.uid],
  );

  function resolveCurrentAssignee(task: Task): {
    uid: string | null;
    name: string;
    code: string;
    avatar: string;
    isBroadcast: boolean;
  } {
    const cleanCode = (task.assignedToEmpCode || '').trim().toUpperCase();
    if (
      task.targetType === 'all' ||
      task.assignedToRole === 'all' ||
      cleanCode === 'ALL' ||
      task.broadcastAll ||
      task.assignedTo === 'ALL'
    ) {
      return { uid: null, name: 'All Employees', code: 'ALL', avatar: '', isBroadcast: true };
    }
    // Message-inbox single source of truth: assignedToUid / assignedToEmpCode / assignedToName / assignedToAvatar first
    const uid =
      (task.assignedToUid !== undefined ? task.assignedToUid : null) ||
      (task.assignedTo && task.assignedTo !== 'ALL' ? task.assignedTo : null) ||
      task.assignedToUids?.[0] ||
      null;
    const fromMember = uid ? memberByUid.get(uid) : undefined;
    const storedName = task.assignedToName || task.assignedToNames?.[0];
    const storedCode =
      (cleanCode && cleanCode !== 'ALL' ? cleanCode : '') ||
      task.assignedToEmployeeCodes?.[0] ||
      task.targetEmployeeCode ||
      '';
    const name = fromMember?.displayName || storedName || (uid ? '1 member' : 'Unassigned');
    const code = (fromMember?.employeeCode || storedCode || '').toUpperCase();
    const avatar = fromMember?.photoURL || task.assignedToAvatar || '';
    return { uid, name, code, avatar, isBroadcast: false };
  }

  function assigneeSummary(task: Task): string {
    const info = resolveCurrentAssignee(task);
    if (info.isBroadcast) return 'All Employees';
    if (info.code) return `${info.name} · ${info.code}`;
    return info.name;
  }

  const oversightGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        code: string;
        avatar: string;
        isBroadcast: boolean;
        tasks: Task[];
      }
    >();
    filtered.forEach((task) => {
      const info = resolveCurrentAssignee(task);
      const key = info.isBroadcast ? '__ALL__' : (info.uid || info.code || '__UNASSIGNED__');
      const existing = map.get(key);
      if (existing) {
        existing.tasks.push(task);
      } else {
        map.set(key, {
          key,
          name: info.name,
          code: info.code,
          avatar: info.avatar,
          isBroadcast: info.isBroadcast,
          tasks: [task],
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.isBroadcast && !b.isBroadcast) return 1;
      if (!a.isBroadcast && b.isBroadcast) return -1;
      return a.name.localeCompare(b.name);
    });
  }, [filtered, memberByUid]);

  function priorityTone(priority: Task['priority']): string {
    if (priority === 'Urgent') return 'text-[#DC2626] dark:text-[#F87171]';
    if (priority === 'High') return 'text-[#D97706] dark:text-[#FBBF24]';
    return 'ink-muted';
  }

  function statusTone(task: Task): string {
    if (isTaskOverdue(task) || task.status === 'overdue') return 'text-[#DC2626] dark:text-[#F87171]';
    if (task.status === 'completed') return 'text-[#16A34A] dark:text-[#4ADE80]';
    if (task.status === 'in_review') return 'text-[#D97706] dark:text-[#FBBF24]';
    return 'ink-muted';
  }

  function openReassignModal(task: Task) {
    setReassignTarget(task);
    setProposedEmpCode('');
    setReassignNote('');
    setReassignError('');
  }

  const reassignCurrent = reassignTarget ? resolveCurrentAssignee(reassignTarget) : null;
  const cleanProposed = proposedEmpCode.trim().toUpperCase();
  const matchedProposedMember = cleanProposed
    ? activeMembers.find((m) => (m.employeeCode || '').trim().toUpperCase() === cleanProposed) || null
    : null;

  async function handleReassignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reassignTarget || !reassignCurrent) return;
    setReassignError('');
    setReassignSubmitting(true);
    try {
      await onRequestReassign({
        sourceTask: reassignTarget,
        fromUid: reassignCurrent.uid,
        fromEmpCode: reassignCurrent.isBroadcast ? null : (reassignCurrent.code || null),
        fromName: reassignCurrent.name,
        toEmpCode: proposedEmpCode,
        reason: reassignNote,
      });
      setReassignTarget(null);
      setProposedEmpCode('');
      setReassignNote('');
    } catch (err) {
      setReassignError(err instanceof Error ? err.message : 'Unable to submit reassign request.');
    } finally {
      setReassignSubmitting(false);
    }
  }

  async function handleManagerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAssignError('');
    setAssigning(true);
    try {
      await onManagerAssign({
        taskCode: taskCodeInput,
        employeeCode: empCodeInput,
        note: managerNote,
      });
      setTaskCodeInput('');
      setEmpCodeInput('');
      setManagerNote('');
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Unable to submit assignment request.');
    } finally {
      setAssigning(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.025em]">
            {isOversightMode ? 'Team Tasks / Oversight' : isManager ? 'My Tasks' : 'Tasks'}
          </h1>
          <p className="text-[13px] ink-muted mt-0.5 font-mono tabular-nums">
            {isOversightMode
              ? `${filtered.length} owner-issued task${filtered.length === 1 ? '' : 's'} tracked live`
              : `${filtered.length} shown · ${baseTasks.length} total`}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!isOversightMode && (
            <div className="inline-flex items-center p-0.5 rounded-md subtle-bg border line-border">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-medium transition-colors ${
                  viewMode === 'list' ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'ink-muted'
                }`}
              >
                <List className="w-3.5 h-3.5" /> List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('board')}
                aria-label="Board view"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-medium transition-colors ${
                  viewMode === 'board' ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'ink-muted'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Board
              </button>
            </div>
          )}

          {isOwner && (
            <button
              type="button"
              onClick={onOpenNewTask}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-primary text-[12px] font-medium"
            >
              <Plus className="w-3.5 h-3.5" /> Assign task
            </button>
          )}
        </div>
      </div>

      {/* Manager View Switcher: Team Tasks / Oversight | My Tasks */}
      {isManager && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center p-0.5 rounded-md subtle-bg border line-border self-start">
            <button
              type="button"
              onClick={() => setManagerScope('oversight')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[12px] font-medium transition-colors ${
                managerScope === 'oversight'
                  ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'ink-muted hover:text-[var(--text-primary)]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Team Tasks / Oversight</span>
              <span className="font-mono text-[10px] tabular-nums opacity-75 ml-0.5">
                {oversightTasks.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setManagerScope('my_tasks')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[12px] font-medium transition-colors ${
                managerScope === 'my_tasks'
                  ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'ink-muted hover:text-[var(--text-primary)]'
              }`}
            >
              <span>My Tasks</span>
              <span className="font-mono text-[10px] tabular-nums opacity-75 ml-0.5">
                {myVisibleTasks.length}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDelegateOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-secondary text-[12px] font-medium self-start sm:self-auto"
          >
            <Send className="w-3.5 h-3.5 ink-muted" />
            <span>Delegate by Task ID</span>
            {delegateOpen ? <ChevronUp className="w-3.5 h-3.5 ink-muted" /> : <ChevronDown className="w-3.5 h-3.5 ink-muted" />}
          </button>
        </div>
      )}

      {/* Collapsible Manager Delegation Gate */}
      {isManager && delegateOpen && (
        <div className="rounded-lg surface-bg border line-border p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-[14px] font-semibold">Assign task via Task ID</h2>
              <p className="text-[12px] ink-muted mt-0.5">
                Enter the Owner&apos;s TSK-XXXX code. Leave EMP-XXXX blank to target all employees. Requires Owner approval before dispatch.
              </p>
            </div>
            <span className="font-mono text-[11px] text-[#D97706] dark:text-[#FBBF24] shrink-0">
              Needs owner approval
            </span>
          </div>

          <form onSubmit={handleManagerSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              required
              value={taskCodeInput}
              onChange={(e) => setTaskCodeInput(e.target.value.toUpperCase())}
              placeholder="TSK-XXXX"
              className="sm:col-span-3 px-3 py-2 rounded-md ui-input font-mono text-[12px] uppercase"
            />
            <input
              value={empCodeInput}
              onChange={(e) => setEmpCodeInput(e.target.value.toUpperCase())}
              placeholder="EMP-XXXX (blank = all)"
              className="sm:col-span-3 px-3 py-2 rounded-md ui-input font-mono text-[12px] uppercase"
            />
            <input
              value={managerNote}
              onChange={(e) => setManagerNote(e.target.value)}
              placeholder="Routing note (optional)"
              className="sm:col-span-4 px-3 py-2 rounded-md ui-input text-[12px]"
            />
            <button
              type="submit"
              disabled={assigning}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md btn-primary text-[12px] font-medium"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{assigning ? 'Sending...' : 'Request'}</span>
            </button>
          </form>

          {assignError && <p className="mt-2 text-[12px] text-[#DC2626] dark:text-[#F87171]">{assignError}</p>}

          {myRequests.length > 0 && (
            <div className="mt-4 pt-3 border-t line-border space-y-1.5">
              {myRequests.slice(0, 4).map((req) => (
                <div key={req.id} className="flex items-center justify-between text-[12px] font-mono tabular-nums">
                  <span className="truncate ink-muted">
                    {req.assignmentType === 'reassign_request'
                      ? `Reassign ${req.taskCode}: ${req.currentEmployeeCode} → ${req.proposedEmployeeCode}`
                      : `${req.taskCode} → ${req.broadcastAll ? 'All employees' : req.targetEmployeeCode}`}
                  </span>
                  <span
                    className={
                      req.status === 'pending_owner_approval'
                        ? 'text-[#D97706] dark:text-[#FBBF24]'
                        : req.status === 'rejected'
                          ? 'text-[#DC2626] dark:text-[#F87171]'
                          : 'text-[#16A34A] dark:text-[#4ADE80]'
                    }
                  >
                    {req.status === 'pending_owner_approval'
                      ? 'Pending approval'
                      : req.status === 'rejected'
                        ? 'Rejected'
                        : 'Approved'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isOversightMode ? 'Search TSK-ID, task, or EMP-ID...' : 'Search tasks or TSK-ID...'}
            className="w-full pl-9 pr-3 py-1.5 rounded-md ui-input text-[13px]"
          />
        </div>

        <div className="inline-flex items-center p-0.5 rounded-md subtle-bg border line-border overflow-x-auto max-w-full">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'today', label: 'Today' },
              { id: 'pending', label: 'Pending' },
              { id: 'in_review', label: 'In Review' },
              { id: 'completed', label: 'Completed' },
              { id: 'overdue', label: 'Overdue' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 rounded text-[12px] font-medium whitespace-nowrap transition-colors ${
                filter === tab.id
                  ? 'surface-bg ink-primary shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'ink-muted hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {isOversightMode ? (
        /* Manager Mandatory Oversight Feed — Grouped by Employee Profile */
        filtered.length === 0 ? (
          <div className="rounded-lg surface-bg border line-border p-10 text-center text-[13px] ink-muted">
            No owner-issued tasks match this filter yet.
          </div>
        ) : (
          <div className="space-y-4">
            {oversightGroups.map((group) => (
              <div
                key={group.key}
                className="rounded-lg surface-bg border line-border overflow-hidden"
              >
                {/* Employee Profile Group Header */}
                <div className="px-4 py-3 border-b line-border subtle-bg flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarCircle
                      src={group.isBroadcast ? undefined : group.avatar}
                      name={group.isBroadcast ? 'AE' : group.name}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold ink-primary truncate leading-tight">
                        {group.name}
                      </p>
                      <p className="font-mono text-[11px] ink-muted tabular-nums mt-0.5">
                        {group.isBroadcast ? 'Broadcast · ALL' : group.code || 'Unassigned'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] ink-muted tabular-nums shrink-0">
                    {group.tasks.length} task{group.tasks.length === 1 ? '' : 's'}
                  </span>
                </div>

                {/* Tasks under this Employee */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b line-border text-[11px] font-medium ink-muted">
                        <th className="px-4 py-2 font-medium">Task ID</th>
                        <th className="px-4 py-2 font-medium">Task</th>
                        <th className="px-4 py-2 font-medium">Assigned</th>
                        <th className="px-4 py-2 font-medium">Status &amp; Progress</th>
                        <th className="px-4 py-2 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y line-border">
                      {group.tasks.map((task) => {
                        const overdue = isTaskOverdue(task);
                        const hasPendingReassign = pendingReassignTaskIds.has(task.id);
                        const pct = Math.min(100, Math.max(0, task.progress || 0));
                        const left = 100 - pct;
                        return (
                          <tr
                            key={task.id}
                            onClick={() => onSelectTask(task)}
                            className="hover:bg-[var(--bg-subtle)]/70 cursor-pointer transition-colors"
                          >
                            <td className="px-4 py-3 font-mono text-[11px] ink-muted tabular-nums whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCopyCode(task.taskCode);
                                }}
                                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                              >
                                <span>{task.taskCode}</span>
                                <Copy className="w-2.5 h-2.5 opacity-55" />
                              </button>
                            </td>
                            <td className="px-4 py-3 max-w-[280px]">
                              <p className="font-medium truncate">{task.title}</p>
                              <p className={`text-[11px] font-mono ${priorityTone(task.priority)}`}>
                                {task.priority} · Due {formatShortDate(task.deadline)}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11.5px] ink-muted tabular-nums whitespace-nowrap">
                              {formatTimestamp(task.createdAt)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span className={`text-[12px] font-medium ${statusTone(task)}`}>
                                  {overdue ? 'Overdue' : statusLabel(task.status)}
                                </span>
                                <span className="font-mono text-[11px] ink-muted tabular-nums">
                                  {pct}% done · {left}% left
                                </span>
                              </div>
                              <div className="mt-1.5 w-32 h-1 rounded-full bg-black/[0.08] dark:bg-white/[0.1] overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    task.status === 'completed'
                                      ? 'bg-[#16A34A] dark:bg-[#4ADE80]'
                                      : overdue
                                        ? 'bg-[#DC2626] dark:bg-[#F87171]'
                                        : 'bg-[#111111] dark:bg-[#EDEDEB]'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td
                              className="px-4 py-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => openReassignModal(task)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md btn-secondary text-[11.5px] font-medium"
                              >
                                <ArrowRightLeft className="w-3 h-3 ink-muted" />
                                <span>{hasPendingReassign ? 'Pending reassign' : 'Request Reassign'}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )
      ) : viewMode === 'list' ? (
        <div className="rounded-lg surface-bg border line-border overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-[13px] ink-muted">
              No tasks match this filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b line-border subtle-bg text-[11px] font-medium ink-muted">
                    <th className="px-4 py-2.5 font-medium">ID</th>
                    <th className="px-4 py-2.5 font-medium">Task</th>
                    <th className="px-4 py-2.5 font-medium">Priority</th>
                    <th className="px-4 py-2.5 font-medium">Assignee</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium text-right">Deadline</th>
                  </tr>
                </thead>
                <tbody className="divide-y line-border">
                  {filtered.map((task) => {
                    const overdue = isTaskOverdue(task);
                    return (
                      <tr
                        key={task.id}
                        onClick={() => onSelectTask(task)}
                        className="hover:bg-[var(--bg-subtle)]/70 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-mono text-[11px] ink-muted tabular-nums whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCopyCode(task.taskCode);
                            }}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                          >
                            <span>{task.taskCode}</span>
                            <Copy className="w-2.5 h-2.5 opacity-55" />
                          </button>
                        </td>
                        <td className="px-4 py-3 font-medium max-w-[300px] truncate">{task.title}</td>
                        <td className={`px-4 py-3 text-[12px] font-medium whitespace-nowrap ${priorityTone(task.priority)}`}>
                          {task.priority}
                        </td>
                        <td className="px-4 py-3 text-[12px] ink-muted whitespace-nowrap">
                          {assigneeSummary(task)}
                        </td>
                        <td className={`px-4 py-3 text-[12px] font-medium whitespace-nowrap ${statusTone(task)}`}>
                          {overdue ? 'Overdue' : statusLabel(task.status)}{' '}
                          <span className="font-mono text-[11px] ink-muted tabular-nums ml-1">
                            {task.progress || 0}%
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] ink-muted tabular-nums text-right whitespace-nowrap">
                          {formatShortDate(task.deadline)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Board View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
          {BOARD_COLUMNS.map((col) => {
            const colTasks = filtered.filter((t) => col.statuses.includes(t.status));
            return (
              <div key={col.id} className="rounded-lg subtle-bg border line-border p-3 space-y-2.5 min-h-[220px]">
                <div className="px-1 flex items-center justify-between text-[12px] font-medium">
                  <span>{col.title}</span>
                  <span className="font-mono text-[11px] ink-muted tabular-nums">{colTasks.length}</span>
                </div>
                {colTasks.length === 0 ? (
                  <p className="px-1 py-6 text-center text-[12px] ink-muted">Empty</p>
                ) : (
                  colTasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onSelectTask(task)}
                      className="w-full rounded-md surface-bg border line-border p-3 text-left hover:border-[var(--text-muted)] transition-colors space-y-2"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] ink-muted tabular-nums">
                        <span>{task.taskCode}</span>
                        <span className={priorityTone(task.priority)}>{task.priority}</span>
                      </div>
                      <p className="text-[13px] font-medium leading-snug line-clamp-2">{task.title}</p>
                      <div className="flex items-center justify-between text-[11px] ink-muted pt-1">
                        <span className="truncate max-w-[140px]">{assigneeSummary(task)}</span>
                        <span className="font-mono tabular-nums flex items-center gap-1.5">
                          {task.rating ? (
                            <span className="inline-flex items-center gap-0.5 text-[#D97706] dark:text-[#FBBF24]">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              {task.rating}
                            </span>
                          ) : null}
                          {formatShortDate(task.deadline)}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Approval-Gated Reassign Request Modal */}
      {reassignTarget && reassignCurrent && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setReassignTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-white/95 dark:bg-[#161616]/95 backdrop-blur-2xl border line-border p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-[16px] font-semibold tracking-[-0.02em]">Request Reassign</h2>
                <p className="text-[12.5px] ink-muted mt-0.5">
                  Requires Owner approval. The task stays with the current assignee until approved.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReassignTarget(null)}
                aria-label="Close"
                className="p-1 rounded ink-muted hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleReassignSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium ink-muted mb-1">
                    Task Code
                  </label>
                  <input
                    readOnly
                    value={reassignTarget.taskCode}
                    className="w-full px-3 py-2 rounded-md ui-input font-mono text-[12px] opacity-80"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium ink-muted mb-1">
                    Current Assignee
                  </label>
                  <input
                    readOnly
                    value={
                      reassignCurrent.isBroadcast
                        ? 'All employees (ALL)'
                        : `${reassignCurrent.code || '—'} · ${reassignCurrent.name.split(' ')[0]}`
                    }
                    className="w-full px-3 py-2 rounded-md ui-input font-mono text-[12px] opacity-80"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1">
                  Proposed New Employee ID
                </label>
                <input
                  required
                  value={proposedEmpCode}
                  onChange={(e) => {
                    setProposedEmpCode(e.target.value.toUpperCase());
                    setReassignError('');
                  }}
                  placeholder="EMP-XXXX"
                  className="w-full px-3 py-2 rounded-md ui-input font-mono text-[12.5px] uppercase"
                />
                {cleanProposed && (
                  matchedProposedMember ? (
                    <p className="mt-1.5 text-[11.5px] text-[#16A34A] dark:text-[#4ADE80]">
                      Proposing {matchedProposedMember.displayName} ({matchedProposedMember.employeeCode})
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[11.5px] text-[#DC2626] dark:text-[#F87171]">
                      No active member found with ID {cleanProposed}
                    </p>
                  )
                )}

                {activeMembers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {activeMembers
                      .filter(
                        (m) =>
                          reassignCurrent.isBroadcast ||
                          m.employeeCode.toUpperCase() !== reassignCurrent.code.toUpperCase(),
                      )
                      .map((m) => {
                        const selected = cleanProposed === m.employeeCode.toUpperCase();
                        return (
                          <button
                            key={m.uid}
                            type="button"
                            onClick={() => {
                              setProposedEmpCode(m.employeeCode.toUpperCase());
                              setReassignError('');
                            }}
                            className={`px-2 py-1 rounded-md border text-[11.5px] transition-colors ${
                              selected
                                ? 'border-[var(--text-primary)] subtle-bg ink-primary font-medium'
                                : 'line-border ink-muted hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {m.displayName.split(' ')[0]}{' '}
                            <span className="font-mono text-[10px] opacity-70">{m.employeeCode}</span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1">
                  Reason / note <span className="font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={reassignNote}
                  onChange={(e) => setReassignNote(e.target.value)}
                  placeholder="Why should this task be reassigned?"
                  className="w-full px-3 py-2 rounded-md ui-input text-[12.5px] leading-relaxed"
                />
              </div>

              {reassignError && (
                <p className="text-[12px] text-[#DC2626] dark:text-[#F87171]">{reassignError}</p>
              )}

              <div className="pt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReassignTarget(null)}
                  className="px-3.5 py-2 rounded-md btn-secondary text-[12.5px] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reassignSubmitting}
                  className="px-4 py-2 rounded-md btn-primary text-[12.5px] font-medium disabled:opacity-50"
                >
                  {reassignSubmitting ? 'Submitting...' : 'Send for approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
