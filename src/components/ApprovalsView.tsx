import { useState } from 'react';
import { Check, X } from 'lucide-react';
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
          Manager task delegations stay queued here until you approve or reject them.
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
          pending.map((task) => (
            <div key={task.id} className="rounded-lg surface-bg border line-border p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span className="text-[#D97706] dark:text-[#FBBF24] font-medium">{task.taskCode}</span>
                  <span className="ink-muted">·</span>
                  <span className="ink-muted">
                    {task.broadcastAll ? 'All employees' : task.targetEmployeeCode}
                  </span>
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

              {task.description && (
                <p className="text-[13px] ink-muted whitespace-pre-wrap leading-relaxed subtle-bg rounded-md p-3 border line-border">
                  {task.description}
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
          ))
        )}
      </div>

      {history.length > 0 && (
        <div className="rounded-lg surface-bg border line-border overflow-hidden">
          <div className="px-5 py-3 border-b line-border subtle-bg text-[12px] font-medium ink-muted">
            Decision history
          </div>
          <div className="divide-y line-border">
            {history.map((item) => (
              <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 text-[13px]">
                <div className="min-w-0 truncate">
                  <span className="font-mono text-[11px] ink-muted mr-2 tabular-nums">{item.taskCode}</span>
                  <span className="font-medium">{item.title}</span>
                  <span className="text-[12px] ink-muted ml-2">by {item.createdByName}</span>
                </div>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    item.status === 'rejected'
                      ? 'text-[#DC2626] dark:text-[#F87171]'
                      : 'text-[#16A34A] dark:text-[#4ADE80]'
                  }`}
                >
                  {statusLabel(item.status)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
