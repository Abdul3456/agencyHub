import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Star } from 'lucide-react';
import { AvatarCircle } from './AvatarCircle';
import { formatTimestamp, isTaskOverdue, roleLabel } from '../lib/utils';
import type { ActivityLog, Member, Task } from '../types/meridian';

interface ReportsViewProps {
  isDark: boolean;
  members: Member[];
  tasks: Task[];
  activityLogs: ActivityLog[];
  onUpdateMemberMeta: (
    target: Member,
    updates: Partial<Pick<Member, 'salary' | 'rating'>>,
  ) => Promise<void>;
}

export function ReportsView({
  isDark,
  members,
  tasks,
  activityLogs,
  onUpdateMemberMeta,
}: ReportsViewProps) {
  const [salaryDrafts, setSalaryDrafts] = useState<Record<string, string>>({});

  const staff = useMemo(
    () => members.filter((m) => m.role !== 'owner' && m.status !== 'removed'),
    [members],
  );

  const kpis = useMemo(() => {
    const active = tasks.filter((t) =>
      ['todo', 'in_progress', 'in_review'].includes(t.status),
    ).length;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const pendingApprovals = tasks.filter(
      (t) => t.status === 'pending_owner_approval',
    ).length;
    const overdue = tasks.filter((t) => isTaskOverdue(t)).length;
    return [
      { label: 'Active Tasks', value: active, tone: 'default' as const },
      { label: 'Completed', value: completed, tone: 'success' as const },
      { label: 'Pending Approvals', value: pendingApprovals, tone: 'warning' as const },
      { label: 'Overdue', value: overdue, tone: 'danger' as const },
    ];
  }, [tasks]);

  const chartData = useMemo(() => {
    return staff.map((m) => {
      const mTasks = tasks.filter(
        (t) =>
          (t.assignedToUids?.includes(m.uid) ||
            (t.broadcastAll && m.role === 'employee')) &&
          t.status !== 'pending_owner_approval' &&
          t.status !== 'rejected',
      );
      return {
        name: m.displayName.split(' ')[0],
        completed: mTasks.filter((t) => t.status === 'completed').length,
        active: mTasks.filter((t) =>
          ['todo', 'in_progress', 'in_review'].includes(t.status),
        ).length,
      };
    });
  }, [staff, tasks]);

  const totalPayroll = useMemo(
    () => staff.reduce((sum, m) => sum + Number(m.salary || 0), 0),
    [staff],
  );

  const completedBarColor = isDark ? '#4ADE80' : '#16A34A';
  const activeBarColor = isDark ? 'rgba(237,237,235,0.22)' : 'rgba(17,17,17,0.16)';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.025em] ink-primary">
          Reports
        </h1>
        <p className="text-[13px] ink-muted mt-0.5">
          Completion performance, ratings, optional payroll ledger, and activity audit log. Owner only.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="rounded-lg surface-bg border line-border px-4 py-4"
          >
            <div className="text-[12px] ink-muted">{item.label}</div>
            <div
              className={`mt-1.5 font-mono text-[26px] font-semibold tabular-nums tracking-tight leading-none ${
                item.tone === 'success' && item.value > 0
                  ? 'text-[#16A34A] dark:text-[#4ADE80]'
                  : item.tone === 'warning' && item.value > 0
                    ? 'text-[#D97706] dark:text-[#FBBF24]'
                    : item.tone === 'danger' && item.value > 0
                      ? 'text-[#DC2626] dark:text-[#F87171]'
                      : 'ink-primary'
              }`}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Minimal Completion Chart */}
      <div className="rounded-lg surface-bg border line-border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <h2 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary">
            Task Completion by Member
          </h2>
          <div className="flex items-center gap-4 text-[11px] font-mono ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-[2px]"
                style={{ backgroundColor: completedBarColor }}
              />
              Completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-[2px]"
                style={{ backgroundColor: activeBarColor }}
              />
              Active
            </span>
          </div>
        </div>

        {chartData.length === 0 ? (
          <div className="h-52 flex items-center justify-center text-[13px] ink-muted">
            Add managers or employees to view delivery metrics.
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={6}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={isDark ? 'rgba(255,255,255,0.08)' : '#E6E6E3'}
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  tick={{ fill: isDark ? '#9A9A95' : '#666664', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: isDark ? '#9A9A95' : '#666664', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{
                    fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                  }}
                  contentStyle={{
                    backgroundColor: isDark ? '#161616' : '#FFFFFF',
                    border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #E6E6E3',
                    borderRadius: '8px',
                    boxShadow: isDark
                      ? '0 10px 24px rgba(0,0,0,0.45)'
                      : '0 6px 20px rgba(0,0,0,0.06)',
                    color: isDark ? '#EDEDEB' : '#111111',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="completed"
                  fill={completedBarColor}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="active"
                  fill={activeBarColor}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={32}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Ratings & Salary Management Table */}
      <div className="rounded-lg surface-bg border line-border overflow-hidden">
        <div className="px-5 py-3.5 border-b line-border flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary">
            Ratings &amp; Salary Management
          </h2>
          <span className="font-mono text-[12px] ink-muted tabular-nums">
            Monthly payroll: ${totalPayroll.toLocaleString()}
          </span>
        </div>

        {staff.length === 0 ? (
          <div className="p-8 text-center text-[13px] ink-muted">
            No team members to evaluate yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b line-border font-mono text-[11px] uppercase tracking-wider ink-muted">
                  <th className="px-5 py-2.5 font-medium">Member</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 font-medium">Rating</th>
                  <th className="px-5 py-2.5 font-medium text-right">Salary (USD / mo)</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((m, idx) => (
                  <tr
                    key={m.uid}
                    className={idx > 0 ? 'border-t line-border' : ''}
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5">
                        <AvatarCircle src={m.photoURL} name={m.displayName} size="xs" />
                        <div>
                          <div className="font-medium ink-primary leading-tight">
                            {m.displayName}
                          </div>
                          <div className="font-mono text-[11px] ink-muted tabular-nums">
                            {m.employeeCode}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 ink-muted">{roleLabel(m.role)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => void onUpdateMemberMeta(m, { rating: s })}
                            aria-label={`Rate ${m.displayName} ${s} stars`}
                            className="p-0.5 transition-colors"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                s <= (m.rating || 0)
                                  ? 'fill-[#D97706] text-[#D97706] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                                  : 'text-black/15 dark:text-white/20'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          value={salaryDrafts[m.uid] ?? String(m.salary || 0)}
                          onChange={(e) =>
                            setSalaryDrafts((prev) => ({
                              ...prev,
                              [m.uid]: e.target.value,
                            }))
                          }
                          className="w-28 text-right px-2.5 py-1 rounded-md ui-input font-mono text-[12px] tabular-nums"
                        />
                        {salaryDrafts[m.uid] !== undefined &&
                          Number(salaryDrafts[m.uid]) !== (m.salary || 0) && (
                            <button
                              type="button"
                              onClick={async () => {
                                const val = Number(salaryDrafts[m.uid] || 0);
                                await onUpdateMemberMeta(m, { salary: val });
                                setSalaryDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[m.uid];
                                  return next;
                                });
                              }}
                              className="px-2.5 py-1 rounded-md btn-primary text-[11px] font-medium"
                            >
                              Save
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity Audit Log */}
      <div className="rounded-lg surface-bg border line-border overflow-hidden">
        <div className="px-5 py-3.5 border-b line-border">
          <h2 className="text-[14px] font-semibold tracking-[-0.015em] ink-primary">
            Activity Log
          </h2>
        </div>
        {activityLogs.length === 0 ? (
          <div className="p-8 text-center text-[13px] ink-muted">
            Workspace actions will appear here automatically.
          </div>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            {activityLogs.map((log, idx) => (
              <div
                key={log.id}
                className={`px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[13px] ${
                  idx > 0 ? 'border-t line-border' : ''
                }`}
              >
                <div className="min-w-0">
                  <span className="font-medium ink-primary">{log.action}</span>
                  <span className="ink-muted mx-2">·</span>
                  <span className="ink-muted">{log.detail}</span>
                </div>
                <span className="font-mono text-[11px] ink-muted shrink-0 tabular-nums">
                  {log.actorName} · {formatTimestamp(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
