import React, { useMemo, useState } from 'react';
import { Copy, LayoutGrid, List, Plus, Search, Send, Star } from 'lucide-react';
import { formatShortDate, isTaskDueToday, isTaskOverdue, statusLabel } from '../lib/utils';
import type { Member, Task, TaskStatus } from '../types/meridian';

interface TasksViewProps {
  tasks: Task[];
  members: Member[];
  currentMember: Member;
  onOpenNewTask: () => void;
  onSelectTask: (task: Task) => void;
  onManagerAssign: (payload: { taskCode: string; employeeCode: string; note: string }) => Promise<void>;
  onCopyCode: (code: string) => void;
}

const BOARD_COLUMNS: { id: TaskStatus | 'open'; title: string; statuses: TaskStatus[] }[] = [
  { id: 'todo', title: 'Assigned', statuses: ['todo'] },
  { id: 'in_progress', title: 'In Progress', statuses: ['in_progress', 'overdue'] },
  { id: 'in_review', title: 'In Review', statuses: ['in_review'] },
  { id: 'completed', title: 'Completed', statuses: ['completed'] },
];

export function TasksView({
  tasks,
  members,
  currentMember,
  onOpenNewTask,
  onSelectTask,
  onManagerAssign,
  onCopyCode,
}: TasksViewProps) {
  const isOwner = currentMember.role === 'owner';
  const isManager = currentMember.role === 'manager';

  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'today' | 'pending' | 'in_review' | 'completed' | 'overdue'>('all');

  // Manager Task ID delegation state
  const [taskCodeInput, setTaskCodeInput] = useState('');
  const [empCodeInput, setEmpCodeInput] = useState('');
  const [managerNote, setManagerNote] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');

  const memberByUid = useMemo(() => {
    const map = new Map<string, Member>();
    members.forEach((m) => map.set(m.uid, m));
    return map;
  }, [members]);

  const visibleTasks = useMemo(() => {
    return tasks.filter(
      (t) =>
        t.status !== 'pending_owner_approval' &&
        t.status !== 'rejected' &&
        (isOwner ||
          t.assignedToUids?.includes(currentMember.uid) ||
          (t.broadcastAll && currentMember.role === 'employee')),
    );
  }, [tasks, isOwner, currentMember]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleTasks.filter((t) => {
      if (filter === 'today' && !isTaskDueToday(t)) return false;
      if (filter === 'pending' && !['todo', 'in_progress'].includes(t.status)) return false;
      if (filter === 'in_review' && t.status !== 'in_review') return false;
      if (filter === 'completed' && t.status !== 'completed') return false;
      if (filter === 'overdue' && !isTaskOverdue(t) && t.status !== 'overdue') return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.taskCode.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q)
      );
    });
  }, [visibleTasks, filter, search]);

  const myRequests = useMemo(
    () => tasks.filter((t) => t.createdByUid === currentMember.uid && t.assignmentType !== 'owner_direct'),
    [tasks, currentMember.uid],
  );

  function assigneeSummary(task: Task): string {
    if (task.broadcastAll) return 'All employees';
    if (!task.assignedToUids || task.assignedToUids.length === 0) return 'Unassigned';
    const first = memberByUid.get(task.assignedToUids[0]);
    if (task.assignedToUids.length === 1) return first?.displayName || '1 member';
    return `${first?.displayName.split(' ')[0] || 'Member'} +${task.assignedToUids.length - 1}`;
  }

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
          <h1 className="text-[22px] font-semibold tracking-[-0.025em]">Tasks</h1>
          <p className="text-[13px] ink-muted mt-0.5 font-mono tabular-nums">
            {filtered.length} shown · {visibleTasks.length} total
          </p>
        </div>

        <div className="flex items-center gap-2">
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

      {/* Manager Delegation Gate */}
      {isManager && (
        <div className="rounded-lg surface-bg border line-border p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-[14px] font-semibold">Assign task via Task ID</h2>
              <p className="text-[12px] ink-muted mt-0.5">
                Enter the Owner&apos;s TSK-XXXX code. Leave EMP-XXXX blank to target all employees. Requires Owner approval before dispatch.
              </p>
            </div>
            <span className="font-mono text-[11px] text-[#D97706] dark:text-[#FBBF24] shrink-0">
              pending_owner_approval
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
              {myRequests.slice(0, 3).map((req) => (
                <div key={req.id} className="flex items-center justify-between text-[12px] font-mono tabular-nums">
                  <span className="truncate ink-muted">
                    {req.taskCode} → {req.broadcastAll ? 'All employees' : req.targetEmployeeCode}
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
                    {statusLabel(req.status)}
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
            placeholder="Search tasks or TSK-ID..."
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
      {viewMode === 'list' ? (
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
                          {overdue ? 'Overdue' : statusLabel(task.status)}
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
                        <span className="truncate max-w-[120px]">{assigneeSummary(task)}</span>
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
    </div>
  );
}
