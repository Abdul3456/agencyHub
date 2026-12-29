import { useMemo } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import {
  formatShortDate,
  formatTimestamp,
  isTaskDueToday,
  isTaskOverdue,
  isTaskVisibleToMember,
  statusLabel,
} from '../lib/utils';
import type { ActivityLog, Member, ReassignRequest, Task, WorkspaceTab } from '../types/meridian';

interface OverviewViewProps {
  currentMember: Member;
  members: Member[];
  tasks: Task[];
  reassignRequests: ReassignRequest[];
  activityLogs: ActivityLog[];
  onApproveDecision: (task: Task, decision: 'approve' | 'reject') => Promise<void>;
  onResolveReassign: (req: ReassignRequest, decision: 'approve' | 'reject') => Promise<void>;
  onSelectTask: (task: Task) => void;
  onNavigate: (tab: WorkspaceTab) => void;
}

export function OverviewView({
  currentMember,
  members,
  tasks,
  reassignRequests,
  activityLogs,
  onApproveDecision,
  onResolveReassign,
  onSelectTask,
  onNavigate,
}: OverviewViewProps) {
  const isOwner = currentMember.role === 'owner';

  const pendingReassignList = useMemo(
    () => reassignRequests.filter((r) => r.status === 'pending').slice(0, 6),
    [reassignRequests],
  );

  const ownerStats = useMemo(() => {
    const activeTeam = members.filter((m) => m.status !== 'removed').length;
    const workTasks = tasks.filter((t) => t.assignmentType !== 'reassign_request');
    const openTasks = workTasks.filter((t) =>
      ['todo', 'pending', 'in_progress', 'review', 'in_review', 'overdue'].includes(t.status),
    ).length;
    const pendingApprovals =
      tasks.filter((t) => t.status === 'pending_owner_approval').length +
      reassignRequests.filter((r) => r.status === 'pending').length;
    const overdue = workTasks.filter((t) => isTaskOverdue(t) || t.status === 'overdue').length;
    return { activeTeam, openTasks, pendingApprovals, overdue };
  }, [members, tasks, reassignRequests]);

  const pendingApprovalList = useMemo(
    () => tasks.filter((t) => t.status === 'pending_owner_approval').slice(0, 6),
    [tasks],
  );

  const myTasks = useMemo(
    () => tasks.filter((t) => isTaskVisibleToMember(t, currentMember)),
    [tasks, currentMember],
  );

  const memberStats = useMemo(() => {
    return {
      today: myTasks.filter((t) => isTaskDueToday(t) && t.status !== 'completed').length,
      pending: myTasks.filter((t) => ['todo', 'pending', 'in_progress'].includes(t.status)).length,
      inReview: myTasks.filter((t) => t.status === 'in_review' || t.status === 'review').length,
      completed: myTasks.filter((t) => t.status === 'completed').length,
      overdue: myTasks.filter((t) => isTaskOverdue(t)).length,
    };
  }, [myTasks]);

  if (!isOwner) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.025em]">Overview</h1>
          <p className="text-[13px] ink-muted mt-0.5">
            Your personal task queue and current status.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Today', value: memberStats.today },
            { label: 'Pending', value: memberStats.pending },
            { label: 'In Review', value: memberStats.inReview, cls: memberStats.inReview ? 'text-[#D97706] dark:text-[#FBBF24]' : '' },
            { label: 'Completed', value: memberStats.completed, cls: memberStats.completed ? 'text-[#16A34A] dark:text-[#4ADE80]' : '' },
            { label: 'Overdue', value: memberStats.overdue, cls: memberStats.overdue ? 'text-[#DC2626] dark:text-[#F87171]' : '' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg surface-bg border line-border p-4">
              <p className="text-[12px] ink-muted">{stat.label}</p>
              <p className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${stat.cls || 'ink-primary'}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        <div className="rounded-lg surface-bg border line-border overflow-hidden">
          <div className="px-5 py-3.5 border-b line-border flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">My active tasks</h2>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex items-center gap-1 text-[12px] ink-muted hover:text-[var(--text-primary)] transition-colors"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {myTasks.length === 0 ? (
            <div className="p-8 text-center text-[13px] ink-muted">
              No tasks assigned to you right now.
            </div>
          ) : (
            <div className="divide-y line-border">
              {myTasks.slice(0, 8).map((task) => {
                const overdue = isTaskOverdue(task);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onSelectTask(task)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[var(--bg-subtle)] transition-colors text-left"
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <span className="font-mono text-[11px] ink-muted tabular-nums shrink-0">{task.taskCode}</span>
                      <span className="text-[13px] font-medium truncate">{task.title}</span>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 text-[12px] font-mono tabular-nums">
                      <span
                        className={
                          overdue
                            ? 'text-[#DC2626] dark:text-[#F87171]'
                            : task.status === 'completed'
                              ? 'text-[#16A34A] dark:text-[#4ADE80]'
                              : task.status === 'in_review'
                                ? 'text-[#D97706] dark:text-[#FBBF24]'
                                : 'ink-muted'
                        }
                      >
                        {overdue ? 'Overdue' : statusLabel(task.status)}
                      </span>
                      <span className="ink-muted">{formatShortDate(task.deadline)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em]">Overview</h1>
        <p className="text-[13px] ink-muted mt-0.5">
          Workspace pulse, pending manager approvals, and recent activity.
        </p>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Active Team', value: ownerStats.activeTeam, tab: 'team' as WorkspaceTab, tone: '' },
          { label: 'Open Tasks', value: ownerStats.openTasks, tab: 'tasks' as WorkspaceTab, tone: '' },
          {
            label: 'Pending Approvals',
            value: ownerStats.pendingApprovals,
            tab: 'approvals' as WorkspaceTab,
            tone: ownerStats.pendingApprovals > 0 ? 'text-[#D97706] dark:text-[#FBBF24]' : '',
          },
          {
            label: 'Overdue',
            value: ownerStats.overdue,
            tab: 'tasks' as WorkspaceTab,
            tone: ownerStats.overdue > 0 ? 'text-[#DC2626] dark:text-[#F87171]' : '',
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.tab)}
            className="rounded-lg surface-bg border line-border p-5 text-left hover:border-[var(--text-muted)] transition-colors"
          >
            <p className="text-[12px] font-medium ink-muted">{card.label}</p>
            <p className={`mt-2 font-mono text-3xl font-semibold tabular-nums tracking-tight ${card.tone || 'ink-primary'}`}>
              {card.value}
            </p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Approvals Needed */}
        <section className="lg:col-span-7 rounded-lg surface-bg border line-border overflow-hidden">
          <div className="px-5 py-3.5 border-b line-border flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Approvals needed</h2>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="inline-flex items-center gap-1 text-[12px] ink-muted hover:text-[var(--text-primary)] transition-colors"
            >
              Open queue <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingReassignList.length === 0 && pendingApprovalList.length === 0 ? (
            <div className="px-5 py-10 text-center text-[13px] ink-muted">
              All reassignment requests and delegations are reviewed.
            </div>
          ) : (
            <div className="divide-y line-border">
              {pendingReassignList.map((req) => (
                <div key={req.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="font-mono text-[11px] text-[#D97706] dark:text-[#FBBF24] tabular-nums">
                        {req.taskCode}
                      </span>
                      <span className="font-medium truncate">{req.taskTitle || 'Reassign request'}</span>
                    </div>
                    <p className="text-[12px] ink-muted mt-0.5 truncate">
                      {req.requestedByName || 'Manager'} · Reassign {req.fromEmpCode || 'ALL'} → {req.toEmpCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onResolveReassign(req, 'reject')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md btn-secondary text-[12px] font-medium text-[#DC2626] dark:text-[#F87171]"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => void onResolveReassign(req, 'approve')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md btn-primary text-[12px] font-medium"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                  </div>
                </div>
              ))}
              {pendingApprovalList.map((task) => (
                <div key={task.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="font-mono text-[11px] text-[#D97706] dark:text-[#FBBF24] tabular-nums">
                        {task.taskCode}
                      </span>
                      <span className="font-medium truncate">{task.title}</span>
                    </div>
                    <p className="text-[12px] ink-muted mt-0.5 truncate">
                      {task.assignmentType === 'reassign_request'
                        ? `${task.createdByName} · Reassign ${task.currentEmployeeCode} → ${task.proposedEmployeeCode}`
                        : `${task.createdByName} → ${task.broadcastAll ? 'All employees' : task.targetEmployeeCode}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onApproveDecision(task, 'reject')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md btn-secondary text-[12px] font-medium text-[#DC2626] dark:text-[#F87171]"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => void onApproveDecision(task, 'approve')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md btn-primary text-[12px] font-medium"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activity */}
        <section className="lg:col-span-5 rounded-lg surface-bg border line-border overflow-hidden">
          <div className="px-5 py-3.5 border-b line-border flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Recent activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-[12px] ink-muted hover:text-[var(--text-primary)] transition-colors"
            >
              Audit log <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {activityLogs.length === 0 ? (
            <div className="px-5 py-10 text-center text-[13px] ink-muted">
              No activity recorded yet.
            </div>
          ) : (
            <div className="divide-y line-border max-h-[340px] overflow-y-auto">
              {activityLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-medium truncate">{log.action}</p>
                    <span className="font-mono text-[10px] ink-muted tabular-nums shrink-0">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-[12px] ink-muted mt-0.5 truncate">{log.detail}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
