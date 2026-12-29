import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import type { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import {
  generateDocId,
  generateEmployeeCode,
  generateInviteCode,
  generateTaskCode,
  getDmChannelId,
  plusDaysIso,
  todayIso,
} from './utils';
import type {
  ActivityLog,
  Business,
  Member,
  Task,
  TaskAttachment,
  TaskPriority,
  TaskStatus,
  UserMembership,
  UserProfile,
  UserRole,
} from '../types/meridian';

/**
 * Ensures /users/{uid} exists and NEVER overwrites activeBusinessId if already present.
 * Returns the user's persisted UserProfile and all existing memberships.
 */
export async function hydrateUserAccount(firebaseUser: User): Promise<{
  profile: UserProfile;
  memberships: UserMembership[];
  ownedBusinesses: Business[];
  activeBusinessId: string;
}> {
  const uid = firebaseUser.uid;
  const userRef = doc(db, 'users', uid);

  let profile: UserProfile | null = null;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      profile = snap.data() as UserProfile;
    } else {
      const newProfile = {
        uid,
        email: firebaseUser.email || '',
        displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Member').slice(0, 120),
        photoURL: (firebaseUser.photoURL || '').slice(0, 1000),
        activeBusinessId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, newProfile);
      profile = {
        ...newProfile,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }

  // Always check existing memberships & owned businesses first — never silently create a new empty workspace
  let memberships: UserMembership[] = [];
  try {
    const mSnap = await getDocs(query(collection(db, `users/${uid}/memberships`), limit(20)));
    memberships = mSnap.docs.map((d) => d.data() as UserMembership);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/memberships`);
  }

  let ownedBusinesses: Business[] = [];
  try {
    const bSnap = await getDocs(
      query(collection(db, 'businesses'), where('ownerUid', '==', uid), limit(20)),
    );
    ownedBusinesses = bSnap.docs.map((d) => d.data() as Business);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'businesses');
  }

  // Pick persisted activeBusinessId if it is still valid
  let resolvedId = profile?.activeBusinessId || '';
  const validIds = new Set<string>([
    ...memberships.map((m) => m.businessId),
    ...ownedBusinesses.map((b) => b.id),
  ]);

  if (resolvedId && !validIds.has(resolvedId)) {
    resolvedId = '';
  }
  if (!resolvedId) {
    if (ownedBusinesses.length > 0) {
      resolvedId = ownedBusinesses[0].id;
    } else if (memberships.length > 0) {
      resolvedId = memberships[0].businessId;
    }
  }

  if (resolvedId && resolvedId !== profile?.activeBusinessId) {
    try {
      await updateDoc(userRef, {
        activeBusinessId: resolvedId,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // non-fatal pointer sync
    }
  }

  return {
    profile: { ...profile!, activeBusinessId: resolvedId },
    memberships,
    ownedBusinesses,
    activeBusinessId: resolvedId,
  };
}

export async function setActiveBusinessPointer(uid: string, businessId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeBusinessId: businessId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createWorkspace(
  firebaseUser: User,
  name: string,
  industry: string,
): Promise<Business> {
  const uid = firebaseUser.uid;
  const businessId = generateDocId('biz');
  const inviteCode = generateInviteCode();
  const cleanName = name.trim().slice(0, 120);
  const cleanIndustry = industry.trim().slice(0, 80);

  const businessData = {
    id: businessId,
    name: cleanName,
    industry: cleanIndustry,
    ownerUid: uid,
    inviteCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ownerMemberData = {
    uid,
    businessId,
    displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Owner').slice(0, 120),
    email: (firebaseUser.email || '').slice(0, 256),
    photoURL: (firebaseUser.photoURL || '').slice(0, 1000),
    role: 'owner' as UserRole,
    title: 'Founder & Owner',
    employeeCode: 'OWN-001',
    status: 'active' as const,
    salary: 0,
    rating: 5,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const membershipData = {
    businessId,
    businessName: cleanName,
    role: 'owner' as UserRole,
    joinedAt: serverTimestamp(),
  };

  const inviteData = {
    code: inviteCode,
    businessId,
    businessName: cleanName,
    ownerUid: uid,
    active: true,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'businesses', businessId), businessData);
    batch.set(doc(db, `businesses/${businessId}/members`, uid), ownerMemberData);
    batch.set(doc(db, `users/${uid}/memberships`, businessId), membershipData);
    batch.set(doc(db, 'inviteCodes', inviteCode), inviteData);
    batch.update(doc(db, 'users', uid), {
      activeBusinessId: businessId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}`);
  }

  await logActivity(businessId, {
    uid,
    name: ownerMemberData.displayName,
    role: 'owner',
    action: 'Workspace created',
    detail: `Initialized ${cleanName} with invite code ${inviteCode}`,
    targetType: 'workspace',
  });

  return {
    id: businessId,
    name: cleanName,
    industry: cleanIndustry,
    ownerUid: uid,
    inviteCode,
  };
}

export async function joinWorkspaceByCode(
  firebaseUser: User,
  rawCode: string,
  role: 'manager' | 'employee',
  title: string,
): Promise<{ businessId: string; businessName: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(code)) {
    throw new Error('Enter a valid invite code like MRD-4K9P.');
  }

  let invite: { businessId: string; businessName: string; active: boolean } | null = null;
  try {
    const snap = await getDoc(doc(db, 'inviteCodes', code));
    if (!snap.exists()) {
      throw new Error('Invite code not found. Double-check the code with your workspace owner.');
    }
    invite = snap.data() as { businessId: string; businessName: string; active: boolean };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Invite code not found')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `inviteCodes/${code}`);
  }

  if (!invite || !invite.active) {
    throw new Error('This invite code is no longer active.');
  }

  const uid = firebaseUser.uid;
  const businessId = invite.businessId;
  const empCode = generateEmployeeCode(role, Math.floor(Math.random() * 80));

  const memberData = {
    uid,
    businessId,
    displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Member').slice(0, 120),
    email: (firebaseUser.email || '').slice(0, 256),
    photoURL: (firebaseUser.photoURL || '').slice(0, 1000),
    role,
    title: (title.trim() || (role === 'manager' ? 'Team Manager' : 'Team Member')).slice(0, 80),
    employeeCode: empCode,
    status: 'active' as const,
    rating: 0,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, `businesses/${businessId}/members`, uid), memberData);
    batch.set(doc(db, `users/${uid}/memberships`, businessId), {
      businessId,
      businessName: invite.businessName,
      role,
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      activeBusinessId: businessId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/members/${uid}`);
  }

  await logActivity(businessId, {
    uid,
    name: memberData.displayName,
    role,
    action: 'Member joined',
    detail: `${memberData.displayName} joined as ${role} (${empCode})`,
    targetType: 'member',
  });

  return { businessId, businessName: invite.businessName };
}

export async function regenerateInviteCode(
  business: Business,
  actor: Member,
): Promise<string> {
  const nextCode = generateInviteCode();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'inviteCodes', nextCode), {
      code: nextCode,
      businessId: business.id,
      businessName: business.name,
      ownerUid: business.ownerUid,
      active: true,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'inviteCodes', business.inviteCode), {
      active: false,
      businessName: business.name,
    });
    batch.update(doc(db, 'businesses', business.id), {
      inviteCode: nextCode,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${business.id}`);
  }

  await logActivity(business.id, {
    uid: actor.uid,
    name: actor.displayName,
    role: actor.role,
    action: 'Invite code rotated',
    detail: `New workspace invite code generated: ${nextCode}`,
    targetType: 'workspace',
  });

  return nextCode;
}

export async function updateBusinessDetails(
  businessId: string,
  updates: { name: string; industry: string },
  actor: Member,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'businesses', businessId), {
      name: updates.name.trim().slice(0, 120),
      industry: updates.industry.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}`);
  }

  await logActivity(businessId, {
    uid: actor.uid,
    name: actor.displayName,
    role: actor.role,
    action: 'Workspace updated',
    detail: `Renamed workspace to ${updates.name.trim()}`,
    targetType: 'workspace',
  });
}

export async function addDirectoryMember(
  businessId: string,
  actor: Member,
  payload: {
    displayName: string;
    email: string;
    role: 'manager' | 'employee';
    title: string;
    salary?: number;
    photoURL?: string;
  },
  existingCount: number,
): Promise<Member> {
  const memberUid = generateDocId('usr');
  const employeeCode = generateEmployeeCode(payload.role, existingCount);

  const memberData = {
    uid: memberUid,
    businessId,
    displayName: payload.displayName.trim().slice(0, 120),
    email: payload.email.trim().slice(0, 256),
    photoURL: (payload.photoURL || '').slice(0, 1000),
    role: payload.role,
    title: (payload.title.trim() || (payload.role === 'manager' ? 'Team Manager' : 'Team Member')).slice(0, 80),
    employeeCode,
    status: 'active' as const,
    salary: Number(payload.salary || 0),
    rating: 0,
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, `businesses/${businessId}/members`, memberUid), memberData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/members/${memberUid}`);
  }

  await logActivity(businessId, {
    uid: actor.uid,
    name: actor.displayName,
    role: actor.role,
    action: 'Member added',
    detail: `Added ${memberData.displayName} as ${payload.role} (${employeeCode})`,
    targetType: 'member',
  });

  return {
    ...memberData,
    joinedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function removeMember(
  businessId: string,
  target: Member,
  actor: Member,
): Promise<void> {
  try {
    await deleteDoc(doc(db, `businesses/${businessId}/members`, target.uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `businesses/${businessId}/members/${target.uid}`);
  }

  await logActivity(businessId, {
    uid: actor.uid,
    name: actor.displayName,
    role: actor.role,
    action: `${target.role === 'manager' ? 'Manager' : 'Employee'} removed`,
    detail: `Removed ${target.displayName} (${target.employeeCode}) from workspace`,
    targetType: 'member',
  });
}

export async function updateMemberMeta(
  businessId: string,
  targetUid: string,
  updates: Partial<Pick<Member, 'salary' | 'rating' | 'title' | 'role'>>,
  actor: Member,
  targetName: string,
): Promise<void> {
  try {
    await updateDoc(doc(db, `businesses/${businessId}/members`, targetUid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/members/${targetUid}`);
  }

  await logActivity(businessId, {
    uid: actor.uid,
    name: actor.displayName,
    role: actor.role,
    action:
      updates.role === 'manager'
        ? 'Promoted to Manager'
        : updates.role === 'employee'
          ? 'Demoted to Employee'
          : updates.salary !== undefined
            ? 'Salary updated'
            : 'Member updated',
    detail:
      updates.role === 'manager'
        ? `Promoted ${targetName} to Manager`
        : updates.role === 'employee'
          ? `Changed ${targetName} role to Employee`
          : `Updated ${targetName}`,
    targetType: updates.salary !== undefined ? 'salary' : 'member',
  });

  if (updates.role) {
    // Best-effort sync to user's private membership index (skipped for directory-only members)
    try {
      await updateDoc(doc(db, `users/${targetUid}/memberships`, businessId), {
        role: updates.role,
      });
    } catch {
      // Directory member without Firebase Auth account, or not yet linked
    }

    await createNotification(
      businessId,
      targetUid,
      updates.role === 'manager' ? 'Promoted to Manager' : 'Role updated to Employee',
      `Your role was updated by ${actor.displayName}.`,
      'system',
    );
  }
}

export async function createOwnerTask(
  businessId: string,
  owner: Member,
  payload: {
    title: string;
    description: string;
    priority: TaskPriority;
    startDate?: string;
    deadline?: string;
    assignedToUids: string[];
    broadcastAll?: boolean;
    targetEmployeeCode?: string;
    attachments?: TaskAttachment[];
  },
): Promise<Task> {
  const id = generateDocId('tsk');
  const taskCode = generateTaskCode();

  const taskData = {
    id,
    businessId,
    taskCode,
    title: payload.title.trim().slice(0, 200),
    description: payload.description.trim().slice(0, 10000),
    priority: payload.priority,
    status: 'todo' as TaskStatus,
    assignmentType: 'owner_direct' as const,
    targetEmployeeCode: (payload.targetEmployeeCode || '').trim().toUpperCase().slice(0, 24),
    broadcastAll: Boolean(payload.broadcastAll),
    assignedToUids: payload.assignedToUids.slice(0, 50),
    createdByUid: owner.uid,
    createdByName: owner.displayName,
    createdByRole: 'owner' as UserRole,
    approvedByUid: owner.uid,
    startDate: payload.startDate || todayIso(),
    deadline: payload.deadline || plusDaysIso(3),
    progress: 0,
    attachments: (payload.attachments || []).slice(0, 20),
    proofOfWork: [],
    rating: 0,
    reviewNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, `businesses/${businessId}/tasks`, id), taskData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/tasks/${id}`);
  }

  await logActivity(businessId, {
    uid: owner.uid,
    name: owner.displayName,
    role: 'owner',
    action: 'Task created',
    detail: `Issued ${taskCode} — ${taskData.title}`,
    targetType: 'task',
  });

  // Notify assigned members
  if (taskData.broadcastAll) {
    await createNotification(businessId, 'all', `New task ${taskCode}`, taskData.title, 'task');
  } else {
    for (const uid of taskData.assignedToUids.slice(0, 10)) {
      await createNotification(businessId, uid, `Assigned ${taskCode}`, taskData.title, 'task');
    }
  }

  return {
    ...taskData,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * STRICT APPROVAL GATE:
 * Manager submits a Task ID assignment. Always enters 'pending_owner_approval'.
 * If employeeCode is blank, targets ALL employees. Otherwise targets that employeeCode.
 */
export async function submitManagerTaskAssignment(
  businessId: string,
  manager: Member,
  payload: {
    taskCode: string;
    employeeCode: string;
    note?: string;
  },
  existingTasks: Task[],
  members: Member[],
): Promise<Task> {
  const cleanCode = payload.taskCode.trim().toUpperCase();
  const sourceTask = existingTasks.find((t) => t.taskCode.toUpperCase() === cleanCode);
  if (!sourceTask) {
    throw new Error(`No task found with code ${cleanCode}. Request the exact Task ID from the Owner.`);
  }

  const cleanEmpCode = payload.employeeCode.trim().toUpperCase();
  let targetUids: string[] = [];
  let broadcastAll = false;

  if (cleanEmpCode) {
    const matched = members.find(
      (m) => m.employeeCode.toUpperCase() === cleanEmpCode && m.role === 'employee',
    );
    if (!matched) {
      throw new Error(`Employee ID ${cleanEmpCode} not found in this workspace.`);
    }
    targetUids = [matched.uid];
  } else {
    broadcastAll = true;
    targetUids = members.filter((m) => m.role === 'employee').map((m) => m.uid).slice(0, 50);
  }

  const id = generateDocId('tsk');
  const assignmentData = {
    id,
    businessId,
    taskCode: sourceTask.taskCode,
    title: sourceTask.title.slice(0, 200),
    description: (payload.note ? `${sourceTask.description}\n\nManager note: ${payload.note}` : sourceTask.description).slice(0, 10000),
    priority: sourceTask.priority,
    status: 'pending_owner_approval' as TaskStatus,
    assignmentType: broadcastAll ? ('manager_request_all' as const) : ('manager_request_specific' as const),
    targetEmployeeCode: cleanEmpCode,
    broadcastAll,
    assignedToUids: targetUids,
    createdByUid: manager.uid,
    createdByName: manager.displayName,
    createdByRole: 'manager' as UserRole,
    approvedByUid: '',
    startDate: sourceTask.startDate || todayIso(),
    deadline: sourceTask.deadline || plusDaysIso(3),
    progress: 0,
    attachments: (sourceTask.attachments || []).slice(0, 20),
    proofOfWork: [],
    rating: 0,
    reviewNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, `businesses/${businessId}/tasks`, id), assignmentData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/tasks/${id}`);
  }

  await logActivity(businessId, {
    uid: manager.uid,
    name: manager.displayName,
    role: 'manager',
    action: 'Approval requested',
    detail: `Submitted ${cleanCode} for ${broadcastAll ? 'ALL employees' : cleanEmpCode}`,
    targetType: 'approval',
  });

  const owner = members.find((m) => m.role === 'owner');
  if (owner) {
    await createNotification(
      businessId,
      owner.uid,
      `Approval needed · ${cleanCode}`,
      `${manager.displayName} wants to assign ${sourceTask.title} to ${broadcastAll ? 'all employees' : cleanEmpCode}`,
      'approval',
    );
  }

  return {
    ...assignmentData,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function decideApproval(
  businessId: string,
  task: Task,
  owner: Member,
  decision: 'approve' | 'reject',
  reviewNote = '',
): Promise<void> {
  const nextStatus: TaskStatus = decision === 'approve' ? 'todo' : 'rejected';
  try {
    await updateDoc(doc(db, `businesses/${businessId}/tasks`, task.id), {
      status: nextStatus,
      approvedByUid: owner.uid,
      reviewNote: reviewNote.slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/tasks/${task.id}`);
  }

  await logActivity(businessId, {
    uid: owner.uid,
    name: owner.displayName,
    role: 'owner',
    action: decision === 'approve' ? 'Assignment approved' : 'Assignment rejected',
    detail: `${decision === 'approve' ? 'Approved' : 'Rejected'} ${task.taskCode} requested by ${task.createdByName}`,
    targetType: 'approval',
  });

  if (decision === 'approve') {
    if (task.broadcastAll) {
      await createNotification(businessId, 'all', `New task ${task.taskCode}`, task.title, 'task');
    } else {
      for (const uid of task.assignedToUids.slice(0, 10)) {
        await createNotification(businessId, uid, `Assigned ${task.taskCode}`, task.title, 'task');
      }
    }
  }
  await createNotification(
    businessId,
    task.createdByUid,
    `${task.taskCode} ${decision === 'approve' ? 'approved' : 'rejected'}`,
    reviewNote || `Owner ${decision === 'approve' ? 'approved' : 'rejected'} your assignment request.`,
    'approval',
  );
}

export async function updateTaskProgress(
  businessId: string,
  task: Task,
  actor: Member,
  updates: {
    status?: TaskStatus;
    progress?: number;
    proofOfWork?: TaskAttachment[];
    rating?: number;
    reviewNote?: string;
  },
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.progress !== undefined) payload.progress = Math.max(0, Math.min(100, Math.round(updates.progress)));
  if (updates.proofOfWork !== undefined) payload.proofOfWork = updates.proofOfWork.slice(0, 20);
  if (updates.rating !== undefined) payload.rating = updates.rating;
  if (updates.reviewNote !== undefined) payload.reviewNote = updates.reviewNote.slice(0, 1000);

  try {
    await updateDoc(doc(db, `businesses/${businessId}/tasks`, task.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/tasks/${task.id}`);
  }

  await logActivity(businessId, {
    uid: actor.uid,
    name: actor.displayName,
    role: actor.role,
    action: updates.status === 'in_review' ? 'Submitted for review' : 'Task updated',
    detail: `${task.taskCode} — status: ${updates.status || task.status} (${updates.progress ?? task.progress}%)`,
    targetType: 'task',
  });
}

export async function deleteTask(businessId: string, task: Task, owner: Member): Promise<void> {
  try {
    await deleteDoc(doc(db, `businesses/${businessId}/tasks`, task.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `businesses/${businessId}/tasks/${task.id}`);
  }

  await logActivity(businessId, {
    uid: owner.uid,
    name: owner.displayName,
    role: 'owner',
    action: 'Task deleted',
    detail: `Removed ${task.taskCode} (${task.title})`,
    targetType: 'task',
  });
}

export async function addTaskComment(
  businessId: string,
  taskId: string,
  actor: Member,
  text: string,
): Promise<void> {
  const id = generateDocId('cmt');
  try {
    await setDoc(doc(db, `businesses/${businessId}/tasks/${taskId}/comments`, id), {
      id,
      taskId,
      authorUid: actor.uid,
      authorName: actor.displayName,
      authorRole: actor.role,
      text: text.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/tasks/${taskId}/comments/${id}`);
  }
}

export async function sendGroupMessage(
  businessId: string,
  sender: Member,
  text: string,
  type: 'text' | 'voice' | 'file' = 'text',
  attachmentUrl = '',
  attachmentName = '',
): Promise<void> {
  const id = generateDocId('msg');
  try {
    await setDoc(doc(db, `businesses/${businessId}/messages`, id), {
      id,
      businessId,
      senderUid: sender.uid,
      senderName: sender.displayName,
      senderRole: sender.role,
      senderPhoto: (sender.photoURL || '').slice(0, 1000),
      text: text.trim().slice(0, 3000),
      type,
      attachmentUrl: attachmentUrl.slice(0, 1000),
      attachmentName: attachmentName.slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/messages/${id}`);
  }
}

export async function deleteGroupMessageByOwner(
  businessId: string,
  messageId: string,
  senderName: string,
  owner: Member,
): Promise<void> {
  try {
    await deleteDoc(doc(db, `businesses/${businessId}/messages`, messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `businesses/${businessId}/messages/${messageId}`);
  }

  await logActivity(businessId, {
    uid: owner.uid,
    name: owner.displayName,
    role: 'owner',
    action: 'Message deleted',
    detail: `Moderated and deleted a message by ${senderName} in Company Group Chat`,
    targetType: 'message',
  });
}

export async function sendDirectMessage(
  businessId: string,
  sender: Member,
  recipientUid: string,
  text: string,
): Promise<void> {
  const channelId = getDmChannelId(sender.uid, recipientUid);
  const participants = [sender.uid, recipientUid].sort();
  const id = generateDocId('dm');
  try {
    await setDoc(doc(db, `businesses/${businessId}/dmChannels/${channelId}/messages`, id), {
      id,
      channelId,
      participants,
      senderUid: sender.uid,
      senderName: sender.displayName,
      senderPhoto: (sender.photoURL || '').slice(0, 1000),
      text: text.trim().slice(0, 3000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/dmChannels/${channelId}/messages/${id}`);
  }
}

export async function logActivity(
  businessId: string,
  entry: {
    uid: string;
    name: string;
    role: UserRole;
    action: string;
    detail: string;
    targetType: ActivityLog['targetType'];
  },
): Promise<void> {
  const id = generateDocId('log');
  try {
    await setDoc(doc(db, `businesses/${businessId}/activityLogs`, id), {
      id,
      businessId,
      actorUid: entry.uid,
      actorName: entry.name.slice(0, 120),
      actorRole: entry.role,
      action: entry.action.slice(0, 120),
      detail: entry.detail.slice(0, 500),
      targetType: entry.targetType,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal audit log write failure
  }
}

export async function createNotification(
  businessId: string,
  recipientUid: string,
  title: string,
  body: string,
  type: 'task' | 'approval' | 'message' | 'system',
): Promise<void> {
  const id = generateDocId('ntf');
  try {
    await setDoc(doc(db, `businesses/${businessId}/notifications`, id), {
      id,
      businessId,
      recipientUid,
      title: title.slice(0, 160),
      body: body.slice(0, 400),
      type,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal notification
  }
}

export async function markNotificationRead(businessId: string, notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, `businesses/${businessId}/notifications`, notifId), {
      read: true,
    });
  } catch {
    // ignore
  }
}

export async function uploadProofFile(
  businessId: string,
  taskId: string,
  file: File | Blob,
  filename: string,
): Promise<{ url: string; name: string; size: number }> {
  const cleanName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const path = `businesses/${businessId}/tasks/${taskId}/${Date.now()}_${cleanName}`;
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file);
  const url = await getDownloadURL(storageRef);
  return { url, name: filename, size: file.size };
}
