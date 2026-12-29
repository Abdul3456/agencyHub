import React, { useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Check,
  ExternalLink,
  Mic,
  Paperclip,
  Play,
  Send,
  Square,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import {
  addTaskComment,
  deleteTask,
  updateTaskProgress,
  uploadProofFile,
} from '../lib/workspaceService';
import {
  extractErrorMessage,
  formatShortDate,
  formatTimestamp,
  isTaskVisibleToMember,
  plusDaysIso,
  statusLabel,
  todayIso,
} from '../lib/utils';
import type {
  Member,
  Task,
  TaskAttachment,
  TaskComment,
  TaskPriority,
  ToastMessage,
} from '../types/meridian';

interface TaskDrawerProps {
  open: boolean;
  mode: 'create' | 'view';
  task: Task | null;
  preselectedUid?: string | null;
  businessId: string;
  currentMember: Member;
  members: Member[];
  onClose: () => void;
  onCreateTask: (payload: {
    title: string;
    description: string;
    priority: TaskPriority;
    startDate: string;
    deadline: string;
    assignedToUids: string[];
    broadcastAll: boolean;
    targetEmployeeCode?: string;
    attachments: TaskAttachment[];
  }) => Promise<void>;
  onToast: (msg: Omit<ToastMessage, 'id'>) => void;
}

export function TaskDrawer({
  open,
  mode,
  task,
  preselectedUid,
  businessId,
  currentMember,
  members,
  onClose,
  onCreateTask,
  onToast,
}: TaskDrawerProps) {
  const isOwner = currentMember.role === 'owner';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [startDate, setStartDate] = useState(todayIso());
  const [deadline, setDeadline] = useState(plusDaysIso(3));
  const [broadcastAll, setBroadcastAll] = useState(false);
  const [empCodeInput, setEmpCodeInput] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [linkUrl, setLinkUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [dispatchError, setDispatchError] = useState('');

  const [progress, setProgress] = useState(0);
  const [proofNote, setProofNote] = useState('');
  const [proofLink, setProofLink] = useState('');
  const [uploading, setUploading] = useState(false);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [rating, setRating] = useState(0);
  const [reviewNote, setReviewNote] = useState('');
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (open && mode === 'create') {
      setTitle('');
      setDescription('');
      setPriority('Medium');
      setStartDate(todayIso());
      setDeadline(plusDaysIso(3));
      const preMember = preselectedUid ? members.find((m) => m.uid === preselectedUid) : undefined;
      setBroadcastAll(false);
      setEmpCodeInput(preMember ? preMember.employeeCode : '');
      setSelectedUids(preselectedUid ? [preselectedUid] : []);
      setLinkUrl('');
      setDispatchError('');
    }
  }, [open, mode, preselectedUid, members]);

  useEffect(() => {
    if (open && mode === 'view' && task) {
      setProgress(task.progress || 0);
      setRating(task.rating || 0);
      setReviewNote(task.reviewNote || '');
    }
  }, [open, mode, task]);

  useEffect(() => {
    if (!open || mode !== 'view' || !task) {
      setComments([]);
      return;
    }
    const q = query(
      collection(db, `businesses/${businessId}/tasks/${task.id}/comments`),
      orderBy('createdAt', 'asc'),
      limit(60),
    );
    const unsub = onSnapshot(
      q,
      (snap) => setComments(snap.docs.map((d) => d.data() as TaskComment)),
      (err) => console.error('Comments subscription error:', err),
    );
    return unsub;
  }, [open, mode, task, businessId]);

  if (!open) return null;

  const assignable = members.filter((m) => m.role !== 'owner' && m.status !== 'removed');
  const employeeMembers = assignable.filter((m) => m.role === 'employee');
  const cleanEmpCode = empCodeInput.trim().toUpperCase();
  const matchedByCode = cleanEmpCode
    ? assignable.find((m) => m.employeeCode.toUpperCase() === cleanEmpCode) || null
    : null;

  function toggleUid(uid: string) {
    setDispatchError('');
    setEmpCodeInput('');
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setDispatchError('');

    let finalBroadcast = broadcastAll;
    let finalAssignedUids = selectedUids;
    let finalEmpCode = '';

    if (cleanEmpCode) {
      if (!matchedByCode) {
        setDispatchError(`No team member found with ID ${cleanEmpCode}.`);
        return;
      }
      finalBroadcast = false;
      finalAssignedUids = [matchedByCode.uid];
      finalEmpCode = matchedByCode.employeeCode;
    } else if (finalBroadcast || selectedUids.length === 0) {
      // Blank EMP-XXXX and no specific member toggled -> broadcast to all employees
      finalBroadcast = true;
      finalAssignedUids = (employeeMembers.length > 0 ? employeeMembers : assignable).map(
        (m) => m.uid,
      );
    }

    setCreating(true);
    try {
      const attachments: TaskAttachment[] = [];
      if (linkUrl.trim()) {
        attachments.push({
          id: `att_${Date.now()}`,
          name: 'Reference link',
          url: linkUrl.trim(),
          type: 'link',
          uploadedBy: currentMember.displayName,
          uploadedAt: new Date().toISOString(),
        });
      }
      await onCreateTask({
        title,
        description,
        priority,
        startDate,
        deadline,
        broadcastAll: finalBroadcast,
        assignedToUids: finalAssignedUids,
        targetEmployeeCode: finalEmpCode,
        attachments,
      });
      onClose();
    } catch (err) {
      console.error('Task creation failed:', err);
      const msg = extractErrorMessage(err, 'Could not save task. Please try again.');
      setDispatchError(msg);
      onToast({ title: 'Could not save task', description: msg, tone: 'error' });
    } finally {
      setCreating(false);
    }
  }

  async function handleStartTask() {
    if (!task) return;
    try {
      await updateTaskProgress(
        businessId,
        task,
        currentMember,
        {
          status: 'in_progress',
          progress: Math.max(task.progress, 15),
        },
        members,
      );
      setProgress(Math.max(task.progress, 15));
      onToast({ title: `${task.taskCode} started`, tone: 'success' });
    } catch (err) {
      console.error('Start task failed:', err);
      onToast({
        title: 'Could not start task',
        description: extractErrorMessage(err),
        tone: 'error',
      });
    }
  }

  async function handleSaveProgress() {
    if (!task) return;
    try {
      await updateTaskProgress(
        businessId,
        task,
        currentMember,
        {
          progress,
          status:
            progress >= 100
              ? 'in_review'
              : task.status === 'todo' || task.status === 'pending'
                ? 'in_progress'
                : task.status,
        },
        members,
      );
      onToast({
        title: 'Progress updated',
        description: `${progress}% done · ${Math.max(0, 100 - progress)}% remaining`,
        tone: 'success',
      });
    } catch (err) {
      console.error('Save progress failed:', err);
      onToast({
        title: 'Could not update progress',
        description: extractErrorMessage(err),
        tone: 'error',
      });
    }
  }

  async function handleSubmitForReview() {
    if (!task) return;
    try {
      await updateTaskProgress(
        businessId,
        task,
        currentMember,
        {
          status: 'in_review',
          progress: 100,
        },
        members,
      );
      setProgress(100);
      onToast({ title: `${task.taskCode} submitted for review`, tone: 'success' });
    } catch (err) {
      console.error('Submit for review failed:', err);
      onToast({
        title: 'Could not submit for review',
        description: extractErrorMessage(err),
        tone: 'error',
      });
    }
  }

  async function handleOwnerComplete() {
    if (!task) return;
    try {
      await updateTaskProgress(
        businessId,
        task,
        currentMember,
        {
          status: 'completed',
          progress: 100,
          rating: rating || 5,
          reviewNote,
        },
        members,
      );
      onToast({ title: `${task.taskCode} completed`, description: `Rated ${rating || 5}/5`, tone: 'success' });
    } catch (err) {
      console.error('Complete task failed:', err);
      onToast({
        title: 'Could not complete task',
        description: extractErrorMessage(err),
        tone: 'error',
      });
    }
  }

  async function handleUploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !task) return;
    setUploading(true);
    try {
      const uploaded = await uploadProofFile(businessId, task.id, file, file.name);
      const entry: TaskAttachment = {
        id: `pow_${Date.now()}`,
        name: uploaded.name,
        url: uploaded.url,
        type: file.type.startsWith('image/') ? 'image' : file.type.startsWith('audio/') ? 'voice' : 'file',
        size: uploaded.size,
        note: proofNote.trim(),
        uploadedBy: currentMember.displayName,
        uploadedAt: new Date().toISOString(),
      };
      await updateTaskProgress(
        businessId,
        task,
        currentMember,
        {
          proofOfWork: [...(task.proofOfWork || []), entry],
        },
        members,
      );
      setProofNote('');
      onToast({ title: 'Proof uploaded', description: file.name, tone: 'success' });
    } catch {
      onToast({ title: 'Storage unavailable', description: 'Attach a deliverable URL instead.', tone: 'warning' });
    } finally {
      setUploading(false);
    }
  }

  async function handleAddProofLink() {
    if (!task || !proofLink.trim()) return;
    const entry: TaskAttachment = {
      id: `pow_${Date.now()}`,
      name: proofNote.trim() || 'Deliverable link',
      url: proofLink.trim(),
      type: 'link',
      note: proofNote.trim(),
      uploadedBy: currentMember.displayName,
      uploadedAt: new Date().toISOString(),
    };
    try {
      await updateTaskProgress(
        businessId,
        task,
        currentMember,
        {
          proofOfWork: [...(task.proofOfWork || []), entry],
        },
        members,
      );
      setProofLink('');
      setProofNote('');
      onToast({ title: 'Proof link attached', tone: 'success' });
    } catch (err) {
      console.error('Add proof link failed:', err);
      onToast({
        title: 'Could not attach link',
        description: extractErrorMessage(err),
        tone: 'error',
      });
    }
  }

  async function toggleVoiceRecord() {
    if (!task) return;
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      audioChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        try {
          const uploaded = await uploadProofFile(businessId, task.id, blob, `voice_${Date.now()}.webm`);
          await updateTaskProgress(
            businessId,
            task,
            currentMember,
            {
              proofOfWork: [
                ...(task.proofOfWork || []),
                {
                  id: `pow_${Date.now()}`,
                  name: 'Voice proof note',
                  url: uploaded.url,
                  type: 'voice',
                  uploadedBy: currentMember.displayName,
                  uploadedAt: new Date().toISOString(),
                },
              ],
            },
            members,
          );
          onToast({ title: 'Voice note attached', tone: 'success' });
        } catch {
          onToast({ title: 'Voice upload requires Storage rules', tone: 'warning' });
        }
      };
      rec.start();
      mediaRecorderRef.current = rec;
      setRecording(true);
    } catch {
      onToast({ title: 'Microphone access denied', tone: 'error' });
    }
  }

  async function handleCommentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!task || !commentText.trim()) return;
    const text = commentText.trim();
    setCommentText('');
    await addTaskComment(businessId, task.id, currentMember, text);
  }

  async function handleDelete() {
    if (!task || !isOwner) return;
    await deleteTask(businessId, task, currentMember);
    onToast({ title: `${task.taskCode} deleted` });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 flex justify-end"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full surface-bg border-l line-border flex flex-col overflow-y-auto shadow-[-12px_0_40px_rgba(0,0,0,0.12)] dark:shadow-[-12px_0_40px_rgba(0,0,0,0.55)]"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 surface-bg border-b line-border">
          <div className="min-w-0 pr-2">
            <p className="font-mono text-[11px] ink-muted tabular-nums">
              {mode === 'create' ? 'New Task' : task?.taskCode}
            </p>
            <h2 className="text-[16px] font-semibold tracking-[-0.02em] truncate">
              {mode === 'create' ? 'Assign task' : task?.title}
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {mode === 'view' && isOwner && task && (
              <button
                type="button"
                onClick={handleDelete}
                aria-label="Delete task"
                className="p-1.5 rounded-md ink-muted hover:text-[#DC2626] dark:hover:text-[#F87171] hover:bg-[var(--bg-subtle)]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="p-1.5 rounded-md ink-muted hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {mode === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 flex-1">
            <div>
              <label className="block text-[12px] font-medium ink-muted mb-1">Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Audit Q1 supplier contracts"
                className="w-full px-3 py-2 rounded-md ui-input text-[14px]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium ink-muted mb-1">
                Description
              </label>
              <textarea
                rows={6}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Full scope, deliverable expectations, and verification criteria..."
                className="w-full px-3 py-2.5 rounded-md ui-input text-[13px] leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full px-2.5 py-2 rounded-md ui-input text-[13px]"
                >
                  {(['Low', 'Medium', 'High', 'Urgent'] as TaskPriority[]).map((p) => (
                    <option key={p} value={p} className="surface-bg ink-primary">
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1">Start</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md ui-input font-mono text-[12px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium ink-muted mb-1">Deadline</label>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-md ui-input font-mono text-[12px]"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-[12px] font-medium ink-muted">
                  Dispatch by Employee ID
                </label>
                <span className="font-mono text-[10px] ink-muted">
                  blank = all employees
                </span>
              </div>

              <input
                value={empCodeInput}
                onChange={(e) => {
                  setEmpCodeInput(e.target.value.toUpperCase());
                  setBroadcastAll(false);
                  setSelectedUids([]);
                  setDispatchError('');
                }}
                placeholder="EMP-XXXX (leave blank to broadcast to all)"
                className="w-full px-3 py-2 rounded-md ui-input font-mono text-[12px] uppercase"
              />

              {cleanEmpCode ? (
                matchedByCode ? (
                  <p className="text-[11.5px] text-[#16A34A] dark:text-[#4ADE80]">
                    Assigning strictly to {matchedByCode.displayName} ({matchedByCode.employeeCode})
                  </p>
                ) : (
                  <p className="text-[11.5px] text-[#DC2626] dark:text-[#F87171]">
                    No member found with ID {cleanEmpCode}
                  </p>
                )
              ) : selectedUids.length === 0 ? (
                <p className="text-[11.5px] ink-muted">
                  Will broadcast to all {employeeMembers.length} employee{employeeMembers.length === 1 ? '' : 's'} in this workspace.
                </p>
              ) : null}

              {dispatchError && (
                <p className="text-[11.5px] text-[#DC2626] dark:text-[#F87171]">{dispatchError}</p>
              )}

              {assignable.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {assignable.map((m) => {
                    const active =
                      cleanEmpCode
                        ? matchedByCode?.uid === m.uid
                        : !broadcastAll && selectedUids.includes(m.uid);
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        onClick={() => toggleUid(m.uid)}
                        className={`px-2.5 py-1 rounded-md border text-[12px] transition-colors ${
                          active
                            ? 'border-[var(--text-primary)] subtle-bg ink-primary font-medium'
                            : 'line-border ink-muted hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {m.displayName}{' '}
                        <span className="font-mono text-[10px] opacity-70">{m.employeeCode}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[12px] font-medium ink-muted mb-1">
                Attachment link <span className="font-normal">(optional)</span>
              </label>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-md ui-input font-mono text-[12px]"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md btn-secondary text-[13px] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 rounded-md btn-primary text-[13px] font-medium"
              >
                {creating ? 'Creating...' : 'Create task'}
              </button>
            </div>
          </form>
        ) : task ? (
          <div className="p-6 space-y-6 flex-1">
            {/* Metadata line */}
            <div className="flex flex-wrap items-center gap-2 text-[12px] font-mono ink-muted tabular-nums">
              <span>{statusLabel(task.status)}</span>
              <span>·</span>
              <span className={task.priority === 'Urgent' ? 'text-[#DC2626] dark:text-[#F87171]' : ''}>
                {task.priority}
              </span>
              <span>·</span>
              <span>Due {formatShortDate(task.deadline)}</span>
              <span>·</span>
              <span>
                {task.targetType === 'all' || task.broadcastAll || task.assignedToEmpCode === 'ALL'
                  ? 'All Employees'
                  : (task.assignedToName || task.assignedToNames?.[0])
                    ? `${task.assignedToName || task.assignedToNames?.[0]}${(task.assignedToEmpCode || task.assignedToEmployeeCodes?.[0]) ? ` (${task.assignedToEmpCode || task.assignedToEmployeeCodes?.[0]})` : ''}`
                    : (task.assignedToEmpCode || `${task.assignedToUids.length} assigned`)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] font-mono ink-muted tabular-nums -mt-3">
              <span>Sent {formatTimestamp(task.createdAt)}</span>
              {(task.originalAssigneeEmpCode || task.originalEmployeeCode) &&
                (task.assignedToEmpCode || task.assignedToEmployeeCodes?.[0]) &&
                (task.originalAssigneeEmpCode || task.originalEmployeeCode) !==
                  (task.assignedToEmpCode || task.assignedToEmployeeCodes?.[0]) && (
                  <span>
                    · Originally assigned to {task.originalAssigneeEmpCode || task.originalEmployeeCode}
                  </span>
                )}
            </div>

            {/* Description */}
            <div>
              <h3 className="text-[12px] font-medium ink-muted mb-1.5">Description</h3>
              <p className="text-[13px] leading-relaxed whitespace-pre-wrap ink-primary">
                {task.description || 'No description provided.'}
              </p>
            </div>

            {/* Attachments */}
            {task.attachments && task.attachments.length > 0 && (
              <div className="pt-4 border-t line-border space-y-2">
                <h3 className="text-[12px] font-medium ink-muted">Attachments</h3>
                {task.attachments.map((att) => (
                  <a
                    key={att.id}
                    href={att.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between px-3 py-2 rounded-md border line-border text-[12px] hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="truncate font-medium">{att.name}</span>
                    <ExternalLink className="w-3.5 h-3.5 ink-muted shrink-0" />
                  </a>
                ))}
              </div>
            )}

            {/* Execution Controls (Owner or current assignee only) */}
            {(isOwner || isTaskVisibleToMember(task, currentMember)) &&
              task.status !== 'pending_owner_approval' &&
              task.status !== 'rejected' && (
              <div className="pt-4 border-t line-border space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium ink-muted">Progress</span>
                  <span className="font-mono text-[12px] font-semibold tabular-nums">
                    {progress}% done · <span className="font-normal ink-muted">{Math.max(0, 100 - progress)}% left</span>
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={progress}
                  onChange={(e) => setProgress(Number(e.target.value))}
                  className="w-full accent-[#111111] dark:accent-[#FFFFFF]"
                />
                <div className="flex flex-wrap gap-2">
                  {(task.status === 'todo' || task.status === 'pending') && (
                    <button
                      type="button"
                      onClick={handleStartTask}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-primary text-[12px] font-medium"
                    >
                      <Play className="w-3 h-3" /> Start Task
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveProgress}
                    className="px-3 py-1.5 rounded-md btn-secondary text-[12px] font-medium"
                  >
                    Update progress
                  </button>
                  {task.status !== 'completed' && task.status !== 'in_review' && (
                    <button
                      type="button"
                      onClick={handleSubmitForReview}
                      className="px-3 py-1.5 rounded-md btn-primary text-[12px] font-medium"
                    >
                      Submit for review
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Proof of Work */}
            <div className="pt-4 border-t line-border space-y-3">
              <h3 className="text-[12px] font-medium ink-muted">
                Proof-of-Work ({task.proofOfWork?.length || 0})
              </h3>

              {task.proofOfWork && task.proofOfWork.length > 0 && (
                <div className="divide-y line-border border line-border rounded-md">
                  {task.proofOfWork.map((item) => (
                    <div key={item.id} className="px-3 py-2.5 flex items-center justify-between gap-3 text-[12px]">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{item.name}</p>
                        <p className="text-[11px] ink-muted font-mono">
                          {item.type} · {item.uploadedBy}
                        </p>
                      </div>
                      {item.type === 'voice' ? (
                        <audio controls src={item.url} className="h-8 max-w-[150px]" />
                      ) : (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 ink-primary hover:underline shrink-0"
                        >
                          Open <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {(isOwner || isTaskVisibleToMember(task, currentMember)) &&
                task.status !== 'completed' &&
                task.status !== 'rejected' && (
                <div className="space-y-2">
                  <input
                    value={proofNote}
                    onChange={(e) => setProofNote(e.target.value)}
                    placeholder="Deliverable note (optional)"
                    className="w-full px-3 py-1.5 rounded-md ui-input text-[12px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-secondary text-[12px] font-medium">
                      <Upload className="w-3.5 h-3.5 ink-muted" />
                      <span>{uploading ? 'Uploading...' : 'Upload proof'}</span>
                      <input type="file" className="hidden" onChange={handleUploadFile} disabled={uploading} />
                    </label>
                    <button
                      type="button"
                      onClick={toggleVoiceRecord}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium border ${
                        recording
                          ? 'border-[#DC2626] text-[#DC2626] dark:border-[#F87171] dark:text-[#F87171]'
                          : 'btn-secondary'
                      }`}
                    >
                      {recording ? <Square className="w-3 h-3" /> : <Mic className="w-3.5 h-3.5 ink-muted" />}
                      <span>{recording ? 'Stop' : 'Voice note'}</span>
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={proofLink}
                      onChange={(e) => setProofLink(e.target.value)}
                      placeholder="Or paste deliverable URL..."
                      className="flex-1 px-3 py-1.5 rounded-md ui-input font-mono text-[12px]"
                    />
                    <button
                      type="button"
                      onClick={handleAddProofLink}
                      disabled={!proofLink.trim()}
                      className="px-2.5 py-1.5 rounded-md btn-secondary disabled:opacity-40"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Owner Review & Rating */}
            {isOwner && task.status !== 'pending_owner_approval' && task.status !== 'rejected' && (
              <div className="pt-4 border-t line-border space-y-2.5">
                <h3 className="text-[12px] font-medium ink-muted">Owner review &amp; rating</h3>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      aria-label={`Rate ${star} stars`}
                      className="p-0.5"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          star <= rating
                            ? 'fill-[#D97706] text-[#D97706] dark:fill-[#FBBF24] dark:text-[#FBBF24]'
                            : 'text-[var(--border-line)]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Review note (optional)"
                  className="w-full px-3 py-1.5 rounded-md ui-input text-[12px]"
                />
                <button
                  type="button"
                  onClick={handleOwnerComplete}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md btn-primary text-[12px] font-medium"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{task.status === 'completed' ? 'Update rating' : 'Approve & complete'}</span>
                </button>
              </div>
            )}

            {/* Comments */}
            <div className="pt-4 border-t line-border space-y-3">
              <h3 className="text-[12px] font-medium ink-muted">Comments ({comments.length})</h3>
              <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                {comments.length === 0 ? (
                  <p className="text-[12px] ink-muted">No comments yet.</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="text-[13px]">
                      <div className="flex items-center gap-2 text-[11px] font-mono ink-muted">
                        <span className="font-sans font-medium ink-primary">{c.authorName}</span>
                        <span>{c.authorRole}</span>
                        <span>·</span>
                        <span>{formatTimestamp(c.createdAt)}</span>
                      </div>
                      <p className="mt-0.5 ink-muted leading-relaxed">{c.text}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Add a comment..."
                  className="flex-1 px-3 py-1.5 rounded-md ui-input text-[13px]"
                />
                <button
                  type="submit"
                  disabled={!commentText.trim()}
                  aria-label="Post comment"
                  className="px-2.5 py-1.5 rounded-md btn-primary"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
