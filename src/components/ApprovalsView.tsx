import { useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { formatTimestamp, statusLabel } from '../lib/utils';
import type { ReassignRequest, Task } from '../types/meridian';

interface ApprovalsViewProps {
  tasks: Task[];
  reassignRequests: ReassignRequest[];
  onDecide: (task: Task, decision: 'approve' | 'reject', note: string) => Promise<void>;
  onResolveReassign: (
    req: ReassignRequest,
    decision: 'approve' | 'reject',
    note: string,
  ) => Promise<void>;
}

export function ApprovalsView({
  tasks,
  reassignRequests,
  onDecide,
  onResolveReassign,
}: ApprovalsViewProps) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const pendingReassigns = reassignRequests.filter((r) => r.status === 'pending');
  const reassignHistory = reassignRequests.filter((r) => r.status !== 'pending').slice(0, 15);

  const pendingLegacy = tasks.filter((t) => t.status === 'pending_owner_approval');
  const legacyHistory = tasks
    .filter((t) => t.assignmentType !== 'owner_direct' && t.status !== 'pending_owner_approval')
    .slice(0, 10);

  async function handleReassignAction(req: ReassignRequest, decision: 'approve' | 'reject') {
    setActionError('');
    setBusyId(req.id);
    try {
      await onResolveReassign(req, decision, notes[req.id] || '');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to process reassignment request.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleLegacyAction(task: Task, decision: 'approve' | 'reject') {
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

  const totalPending = pendingReassigns.length + pendingLegacy.length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em]">Approvals</h1>
        <p className="text-[13px] ink-muted mt-0.5">
          Reassignment requests and manager delegations stay queued here until you approve or reject them.
        </p>
      </div>

      {actionError && (
        <div className="rounded-lg border border-[#DC2626]/30 bg-[#DC2626]/8 px-4 py-3 text-[13px] text-[#DC2626] dark:text-[#F87171]">
          {actionError}
        </div>
      )}

      <div className="space-y-3">
        {totalPending === 0 ? (
          <div className="rounded-lg surface-bg border line-border p-10 text-center text-[13px] ink-muted">
            No pending approvals.
          </div>
        ) : (
          <>
            {/* New subcollection reassignRequests */}
            {pendingReassigns.map((req) => (
              <div key={req.id} className="rounded-lg surface-bg border line-border p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                    <span className="text-[#D97706] dark:text-[#FBBF24] font-medium">
                      Reassign Request
                    </span>
                    <span className="ink-muted">·</span>
                    <span className="ink-primary font-medium">{req.taskCode}</span>
                  </div>
                  <span className="font-mono text-[11px] ink-muted tabular-nums">
                    {formatTimestamp(req.createdAt)}
                  </span>
                </div>

                <div>
                  <h3 className="text-[15px] font-semibold">
                    {req.taskTitle || req.taskCode}
                  </h3>
                  <p className="text-[12px] ink-muted mt-0.5">
                    Requested by{' '}
                    <span className="font-medium ink-primary">{req.requestedByName || 'Manager'}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 rounded-md subtle-bg border line-border text-[12.5px]">
                  <div>
                    <span className="text-[11px] ink-muted block">Current assignee</span>
                    <span className="font-mono font-medium ink-primary tabular-nums">
                      {req.fromEmpCode || 'ALL'}
                    </span>
                    {req.fromName && req.fromName !== req.fromEmpCode && (
                      <span className="ink-muted ml-1.5">{req.fromName}</span>
                    )}
                  </div>
                  <ArrowRight className="w-4 h-4 ink-muted shrink-0" />
                  <div>
                    <span className="text-[11px] ink-muted block">Proposed assignee</span>
                    <span className="font-mono font-medium text-[#16A34A] dark:text-[#4ADE80] tabular-nums">
                      {req.toEmpCode}
                    </span>
                    {req.toName && (
                      <span className="ink-primary font-medium ml-1.5">{req.toName}</span>
                    )}
                  </div>
                </div>

                {req.reason && (
                  <p className="text-[13px] ink-muted whitespace-pre-wrap leading-relaxed subtle-bg rounded-md p-3 border line-border">
                    {req.reason}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
                  <input
                    value={notes[req.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    placeholder="Optional decision note..."
                    className="flex-1 px-3 py-1.5 rounded-md ui-input text-[13px]"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleReassignAction(req, 'reject')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md btn-secondary text-[12px] font-medium text-[#DC2626] dark:text-[#F87171] disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleReassignAction(req, 'approve')}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-md btn-primary text-[12px] font-medium disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Legacy / delegation requests stored in tasks */}
            {pendingLegacy.map((task) => {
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
                        onClick={() => handleLegacyAction(task, 'reject')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md btn-secondary text-[12px] font-medium text-[#DC2626] dark:text-[#F87171] disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" /> Reject
                      </button>
                      <button
                        type="button"
                        disabled={busyId === task.id}
                        onClick={() => handleLegacyAction(task, 'approve')}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-md btn-primary text-[12px] font-medium disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      {(reassignHistory.length > 0 || legacyHistory.length > 0) && (
        <div className="rounded-lg surface-bg border line-border overflow-hidden">
          <div className="px-5 py-3 border-b line-border subtle-bg text-[12px] font-medium ink-muted">
            Decision history
          </div>
          <div className="divide-y line-border">
            {reassignHistory.map((item) => (
              <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
                <div className="min-w-0 truncate">
                  <span className="font-mono text-[11px] ink-muted mr-2 tabular-nums">{item.taskCode}</span>
                  <span className="font-medium">{item.taskTitle || 'Task reassignment'}</span>
                  <span className="font-mono text-[11px] ink-muted ml-2 tabular-nums">
                    {item.fromEmpCode || 'ALL'} → {item.toEmpCode}
                  </span>
                </div>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    item.status === 'rejected'
                      ? 'text-[#DC2626] dark:text-[#F87171]'
                      : 'text-[#16A34A] dark:text-[#4ADE80]'
                  }`}
                >
                  {item.status === 'rejected' ? 'Rejected' : 'Approved'}
                </span>
              </div>
            ))}
            {legacyHistory.map((item) => {
              const rejected = item.status === 'rejected' || item.approvalStatus === 'rejected';
              return (
                <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
                  <div className="min-w-0 truncate">
                    <span className="font-mono text-[11px] ink-muted mr-2 tabular-nums">{item.taskCode}</span>
                    <span className="font-medium">{item.title}</span>
                    <span className="text-[12px] ink-muted ml-2">by {item.createdByName}</span>
                  </div>
                  <span
                    className={`font-mono text-[11px] shrink-0 ${
                      rejected
                        ? 'text-[#DC2626] dark:text-[#F87171]'
                        : 'text-[#16A34A] dark:text-[#4ADE80]'
                    }`}
                  >
                    {statusLabel(item.status)}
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
