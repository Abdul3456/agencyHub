import { useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { formatTimestamp, statusLabel } from '../lib/utils';
import type { Task } from '../types/meridian';

interface ApprovalsViewProps {
  tasks: Task[];
  onDecide: (task: Task, decision: 'approve' | 'reject', note: string) => Promise<void>;
}

export function ApprovalsView({ tasks, onDecide }: ApprovalsViewProps) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const pending = tasks.filter((t) => t.status === 'pending_owner_approval');
  const history = tasks
    .filter((t) => t.assignmentType !== 'owner_direct' && t.status !== 'pending_owner_approval')
    .slice(0, 15);

  async function handleAction(task: Task, decision: 'approve' | 'reject') {
    setActionError('');
    setBusyId(task.id);
    try {
      await onDecide(task, decision, notes[task.id] || '');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to process approval.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em]">Approvals</h1>
        <p className="text-[13px] ink-muted mt-0.5">
          Manager delegations and reassignment requests stay queued here until you approve or reject them.
        </p>
      </div>

      {actionError && (
        <div className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/8 px-4 py-3 text-[13px] text-[#DC2626] dark:text-[#F87171]">
          {actionError}
        </div>
      )}

      <div className="space-y-3">
        {pending.length === 0 ? (
          <div className="rounded-lg surface-bg border line-border p-10 text-center text-[13px] ink-muted">
            No pending approvals.
          </div>
        ) : (
          pending.map((task) => {
            const isReassign = task.assignmentType === 'reassign_request';
            return (
              <div key={task.id} className="rounded-lg surface-bg border line-border p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                    <span className="text-[#D97706] dark:text-[#FBBF24] font-medium">
                      {isReassign ? 'Reassign Request' : 'Delegation'}
                    </span>
                    <span className="ink-muted">·</span>
                    <span className="ink-primary font-medium">{task.taskCode}</span>
                    {!isReassign && (
                      <>
                        <span className="ink-muted">·</span>
                        <span className="ink-muted">
                          {task.broadcastAll ? 'All employees' : task.targetEmployeeCode}
                        </span>
                      </>
                    )}
                    <span className="ink-muted">·</span>
                    <span className="ink-muted">{task.priority}</span>
                  </div>
                  <span className="font-mono text-[11px] ink-muted tabular-nums">
                    {formatTimestamp(task.createdAt)}
                  </span>
                </div>

                <div>
                  <h3 className="text-[15px] font-semibold">{task.title}</h3>
                  <p className="text-[12px] ink-muted mt-0.5">
                    Requested by <span className="font-medium ink-primary">{task.createdByName}</span>
                  </p>
                </div>

                {isReassign && (
                  <div className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 rounded-md subtle-bg border line-border text-[12.5px]">
                    <div>
                      <span className="text-[11px] ink-muted block">Current assignee</span>
                      <span className="font-mono font-medium ink-primary tabular-nums">
                        {task.currentEmployeeCode || 'ALL'}
                      </span>
                      {task.currentAssigneeName && (
                        <span className="ink-muted ml-1.5">{task.currentAssigneeName}</span>
                      )}
                    </div>
                    <ArrowRight className="w-4 h-4 ink-muted shrink-0" />
                    <div>
                      <span className="text-[11px] ink-muted block">Proposed assignee</span>
                      <span className="font-mono font-medium text-[#16A34A] dark:text-[#4ADE80] tabular-nums">
                        {task.proposedEmployeeCode}
                      </span>
                      {task.proposedAssigneeName && (
                        <span className="ink-primary font-medium ml-1.5">
                          {task.proposedAssigneeName}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {(isReassign ? task.reassignmentNote : task.description) && (
                  <p className="text-[13px] ink-muted whitespace-pre-wrap leading-relaxed subtle-bg rounded-md p-3 border line-border">
                    {isReassign ? task.reassignmentNote : task.description}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                  <input
                    value={notes[task.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [task.id]: e.target.value }))}
                    placeholder="Optional decision note..."
                    className="flex-1 px-3 py-1.5 rounded-md ui-input text-[13px]"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === task.id}
                      onClick={() => handleAction(task, 'reject')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md btn-secondary text-[12px] font-medium text-[#DC2626] dark:text-[#F87171]"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === task.id}
                      onClick={() => handleAction(task, 'approve')}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-md btn-primary text-[12px] font-medium"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {history.length > 0 && (
        <div className="rounded-lg surface-bg border line-border overflow-hidden">
          <div className="px-5 py-3 border-b line-border subtle-bg text-[12px] font-medium ink-muted">
            Decision history
          </div>
          <div className="divide-y line-border">
            {history.map((item) => {
              const isReassign = item.assignmentType === 'reassign_request';
              const rejected = item.status === 'rejected' || item.approvalStatus === 'rejected';
              return (
                <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
                  <div className="min-w-0 truncate">
                    <span className="font-mono text-[11px] ink-muted mr-2 tabular-nums">{item.taskCode}</span>
                    <span className="font-medium">{item.title}</span>
                    {isReassign ? (
                      <span className="font-mono text-[11px] ink-muted ml-2 tabular-nums">
                        {item.currentEmployeeCode} → {item.proposedEmployeeCode}
                      </span>
                    ) : (
                      <span className="text-[12px] ink-muted ml-2">by {item.createdByName}</span>
                    )}
                  </div>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      rejected
                        ? 'text-[#DC2626] dark:text-[#F87171]'
                        : 'text-[#16A34A] dark:text-[#4ADE80]'
                    }`}
                  >
                    {isReassign
                      ? rejected
                        ? 'Rejected'
                        : 'Reassigned'
                      : statusLabel(item.status)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
