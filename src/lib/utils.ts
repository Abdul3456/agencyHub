import { format, isBefore, isToday, parseISO, startOfDay } from 'date-fns';
import type { Member, Task, TaskStatus } from '../types/meridian';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function generateTaskCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `TSK-${num}`;
}

export function generateEmployeeCode(role: 'owner' | 'manager' | 'employee', existingCount: number): string {
  const prefix = role === 'owner' ? 'OWN' : role === 'manager' ? 'MGR' : 'EMP';
  const num = 101 + existingCount + Math.floor(Math.random() * 20);
  return `${prefix}-${num}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 4; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `MRD-${part}`;
}

export function buildInviteUrl(code: string): string {
  const clean = code.trim().toUpperCase();
  if (typeof window === 'undefined') return `/?invite=${clean}`;
  return `${window.location.origin}/?invite=${encodeURIComponent(clean)}`;
}

export function generateDocId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function getDmChannelId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

export function getInitials(name: string): string {
  const parts = (name || 'M').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatShortDate(value?: string | null): string {
  if (!value) return '—';
  try {
    return format(parseISO(value), 'MMM d');
  } catch {
    return value;
  }
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (!val || typeof val !== 'object') return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips any `undefined` object properties before writing to Firestore.
 * Firestore throws synchronously if any field value is `undefined`.
 * Leaves Date, Timestamp, and FieldValue sentinels (e.g. serverTimestamp) untouched.
 */
export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    if (Array.isArray(val)) {
      out[key] = val.map((item) => {
        if (isPlainObject(item)) {
          return stripUndefined(item);
        }
        return item === undefined ? null : item;
      });
    } else if (isPlainObject(val)) {
      out[key] = stripUndefined(val);
    } else {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Extracts a clear, user-readable message from standard Errors or JSON-encoded FirestoreErrorInfo.
 */
export function extractErrorMessage(err: unknown, fallback = 'Please try again.'): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // plain error message
    }
    return err.message || fallback;
  }
  return typeof err === 'string' && err.trim() ? err.trim() : fallback;
}

export function formatTimestamp(value: unknown): string {
  if (!value) return 'Just now';
  try {
    if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
      return format((value as { toDate: () => Date }).toDate(), 'MMM d, h:mm a');
    }
    if (typeof value === 'string') {
      return format(parseISO(value), 'MMM d, h:mm a');
    }
    if (value instanceof Date) {
      return format(value, 'MMM d, h:mm a');
    }
  } catch {
    return 'Just now';
  }
  return 'Just now';
}

export function formatTimeOnly(value: unknown): string {
  if (!value) return '';
  try {
    if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
      return format((value as { toDate: () => Date }).toDate(), 'h:mm a');
    }
    if (typeof value === 'string') {
      return format(parseISO(value), 'h:mm a');
    }
  } catch {
    return '';
  }
  return '';
}

export function isTaskOverdue(task: Task): boolean {
  if (task.status === 'completed' || task.status === 'rejected' || task.status === 'pending_owner_approval') {
    return false;
  }
  if (!task.deadline) return false;
  try {
    const dl = parseISO(task.deadline);
    return isBefore(dl, startOfDay(new Date()));
  } catch {
    return false;
  }
}

export function isTaskDueToday(task: Task): boolean {
  if (!task.deadline) return false;
  try {
    return isToday(parseISO(task.deadline));
  } catch {
    return false;
  }
}

export function isOversightTask(task: Task): boolean {
  return (
    task.assignmentType !== 'reassign_request' &&
    task.status !== 'pending_owner_approval' &&
    task.status !== 'rejected' &&
    task.status !== 'draft'
  );
}

/**
 * Message-inbox style visibility:
 * - Single source of truth is `assignedToUid` whenever present on the document.
 * - NEVER checks stale `assignedToUids` / `assignedToEmployeeCodes` arrays on routed tasks.
 */
export function isTaskVisibleToMember(task: Task, member: Member): boolean {
  if (task.assignmentType === 'reassign_request') {
    return false;
  }
  if (
    task.status === 'pending_owner_approval' ||
    task.status === 'rejected' ||
    task.status === 'draft'
  ) {
    return false;
  }
  if (task.approvalStatus && task.approvalStatus !== 'approved' && task.approvalStatus !== 'none') {
    return false;
  }
  if (member.role === 'owner') {
    return true;
  }

  // Primary message-inbox rule: assignedToUid OR assignedToEmpCode OR broadcast targetType === 'all'
  const memberCode = (member.employeeCode || '').trim().toUpperCase();
  const taskEmpCode = (task.assignedToEmpCode || '').trim().toUpperCase();

  if ('assignedToUid' in task && task.assignedToUid !== undefined) {
    if (task.assignedToUid === member.uid) {
      return true;
    }
    if (memberCode && taskEmpCode && taskEmpCode !== 'ALL' && taskEmpCode === memberCode) {
      return true;
    }
    if ((task.targetType === 'all' || taskEmpCode === 'ALL') && member.role === 'employee') {
      return true;
    }
    return false;
  }

  // Legacy fallback only for tasks created before assignedToUid was introduced
  const directUid = task.assignedTo === member.uid;
  const directCode = Boolean(memberCode && taskEmpCode && taskEmpCode !== 'ALL' && taskEmpCode === memberCode);
  const isBroadcast =
    task.targetType === 'all' ||
    taskEmpCode === 'ALL' ||
    task.assignedTo === 'ALL' ||
    task.broadcastAll === true;

  if (directUid || directCode) {
    return true;
  }
  if (isBroadcast && member.role === 'employee') {
    return true;
  }
  return false;
}

export function statusLabel(status: TaskStatus): string {
  switch (status) {
    case 'draft': return 'Draft';
    case 'todo': return 'Assigned';
    case 'pending': return 'Pending';
    case 'in_progress': return 'In progress';
    case 'review': return 'In review';
    case 'in_review': return 'In review';
    case 'completed': return 'Completed';
    case 'overdue': return 'Overdue';
    case 'pending_owner_approval': return 'Awaiting approval';
    case 'rejected': return 'Rejected';
  }
}

export function roleLabel(role: 'owner' | 'manager' | 'employee'): string {
  switch (role) {
    case 'owner': return 'Owner';
    case 'manager': return 'Manager';
    case 'employee': return 'Employee';
  }
}

export function todayIso(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function plusDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return format(d, 'yyyy-MM-dd');
}
