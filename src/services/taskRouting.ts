import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateDocId, stripUndefined } from '../lib/utils';
import type { Member, ReassignRequest, Task } from '../types/meridian';

function normalizeCode(raw: string): string {
  return (raw || '').trim().toUpperCase();
}

/**
 * Look up an active workspace member by normalized EMP-XXXX / MGR-XXXX code.
 */
export async function findMemberByEmpCode(
  businessId: string,
  rawCode: string,
): Promise<Member | null> {
  const code = normalizeCode(rawCode);
  if (!code) return null;

  try {
    const snap = await getDocs(
      query(collection(db, `businesses/${businessId}/members`), limit(200)),
    );
    const match = snap.docs
      .map((d) => d.data() as Member)
      .find(
        (m) =>
          m.status !== 'removed' &&
          normalizeCode(m.employeeCode) === code,
      );
    return match || null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `businesses/${businessId}/members`);
  }
}

/**
 * Message-inbox style task router:
 * - If rawEmpCode is blank -> routes as broadcast ("all").
 * - If rawEmpCode is provided -> looks up member by code and sets assignedToUid / assignedToEmpCode / assignedToRole.
 */
export async function assignTaskByEmpCode(
  businessId: string,
  taskId: string,
  rawEmpCode: string,
  actorUid: string,
  options?: { setOriginal?: boolean },
): Promise<{
  taskId: string;
  targetMember: Member | null;
  targetType: 'single' | 'all';
}> {
  const cleanCode = normalizeCode(rawEmpCode);
  const taskRef = doc(db, `businesses/${businessId}/tasks`, taskId);

  if (!cleanCode) {
    const broadcastUpdate: Record<string, unknown> = {
      assignedToUid: null,
      assignedToEmpCode: 'ALL',
      assignedToName: 'All Employees',
      assignedToAvatar: null,
      assignedToRole: 'all',
      targetType: 'all',
      broadcastAll: true,
      assignedTo: 'ALL',
      targetEmployeeCode: '',
      assignedToUids: [],
      assignedToEmployeeCodes: [],
      assignedToNames: ['All Employees'],
      lastApprovedByUid: actorUid,
      approvedByUid: actorUid,
      approvedBy: actorUid,
      approvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (options?.setOriginal) {
      broadcastUpdate.originalAssigneeUid = null;
      broadcastUpdate.originalAssigneeEmpCode = 'ALL';
      broadcastUpdate.originalEmployeeCode = '';
    }
    try {
      await updateDoc(taskRef, stripUndefined(broadcastUpdate));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/tasks/${taskId}`);
    }
    return { taskId, targetMember: null, targetType: 'all' };
  }

  const targetMember = await findMemberByEmpCode(businessId, cleanCode);
  if (!targetMember) {
    throw new Error(`No active team member found with Employee ID ${cleanCode}.`);
  }

  const normalizedEmpCode = normalizeCode(targetMember.employeeCode);
  const singleUpdate: Record<string, unknown> = {
    assignedToUid: targetMember.uid,
    assignedToEmpCode: normalizedEmpCode,
    assignedToName: (targetMember.displayName || 'Team Member').slice(0, 120),
    assignedToAvatar: targetMember.photoURL || null,
    assignedToRole: targetMember.role,
    targetType: 'single',
    broadcastAll: false,
    assignedTo: targetMember.uid,
    targetEmployeeCode: normalizedEmpCode,
    assignedToUids: [targetMember.uid],
    assignedToEmployeeCodes: [normalizedEmpCode],
    assignedToNames: [(targetMember.displayName || 'Team Member').slice(0, 120)],
    lastApprovedByUid: actorUid,
    approvedByUid: actorUid,
    approvedBy: actorUid,
    approvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (options?.setOriginal) {
    singleUpdate.originalAssigneeUid = targetMember.uid;
    singleUpdate.originalAssigneeEmpCode = normalizedEmpCode;
    singleUpdate.originalEmployeeCode = normalizedEmpCode;
  }

  try {
    await updateDoc(taskRef, stripUndefined(singleUpdate));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/tasks/${taskId}`);
  }

  return { taskId, targetMember, targetType: 'single' };
}

/**
 * Creates an approval-gated reassignment request in businesses/{businessId}/reassignRequests/{requestId}.
 * Does NOT modify businesses/{businessId}/tasks/{taskId} until the Owner explicitly approves.
 */
export async function requestTaskReassignment(
  businessId: string,
  params: {
    taskId: string;
    taskCode: string;
    taskTitle?: string;
    fromUid: string | null;
    fromEmpCode: string | null;
    fromName?: string;
    toEmpCode: string;
    reason: string;
    requestedByUid: string;
    requestedByName?: string;
    ownerUid?: string;
  },
): Promise<ReassignRequest> {
  const normalizedToCode = normalizeCode(params.toEmpCode);
  if (!normalizedToCode) {
    throw new Error('Enter the proposed new Employee ID (e.g. EMP-209).');
  }

  const targetMember = await findMemberByEmpCode(businessId, normalizedToCode);
  if (!targetMember) {
    throw new Error(`No active team member found with Employee ID ${normalizedToCode}.`);
  }

  const normalizedFromCode = params.fromEmpCode ? normalizeCode(params.fromEmpCode) : null;
  if (normalizedFromCode && normalizedFromCode === normalizeCode(targetMember.employeeCode)) {
    throw new Error(`${params.taskCode} is already assigned to ${normalizedFromCode}.`);
  }

  const requestId = generateDocId('rrq');
  const cleanTaskCode = normalizeCode(params.taskCode);
  const cleanReason = (params.reason || '').trim().slice(0, 1000);
  const finalToCode = normalizeCode(targetMember.employeeCode);

  const reqDoc = {
    id: requestId,
    businessId,
    taskId: params.taskId,
    taskCode: cleanTaskCode,
    taskTitle: (params.taskTitle || '').slice(0, 200),
    fromUid: params.fromUid || null,
    fromEmpCode: normalizedFromCode,
    fromName: (params.fromName || (normalizedFromCode ? normalizedFromCode : 'All employees')).slice(0, 120),
    toUid: targetMember.uid,
    toEmpCode: finalToCode,
    toName: targetMember.displayName.slice(0, 120),
    reason: cleanReason,
    status: 'pending' as const,
    requestedByUid: params.requestedByUid,
    requestedByName: (params.requestedByName || 'Manager').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, `businesses/${businessId}/reassignRequests`, requestId), reqDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/reassignRequests/${requestId}`);
  }

  // Non-fatal activity log + owner notification
  try {
    const logId = generateDocId('log');
    await setDoc(doc(db, `businesses/${businessId}/activityLogs`, logId), {
      id: logId,
      businessId,
      actorUid: params.requestedByUid,
      actorName: (params.requestedByName || 'Manager').slice(0, 120),
      actorRole: 'manager',
      action: 'reassign_requested',
      detail: `Requested moving ${cleanTaskCode} from ${normalizedFromCode || 'ALL'} to ${finalToCode} (${targetMember.displayName})`,
      targetType: 'approval',
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }

  if (params.ownerUid) {
    try {
      const notifId = generateDocId('ntf');
      await setDoc(doc(db, `businesses/${businessId}/notifications`, notifId), {
        id: notifId,
        businessId,
        recipientUid: params.ownerUid,
        title: `Reassign request · ${cleanTaskCode}`,
        body: `${params.requestedByName || 'Manager'} wants to move ${cleanTaskCode} from ${normalizedFromCode || 'All'} to ${finalToCode}`,
        type: 'approval',
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-fatal
    }
  }

  return {
    ...reqDoc,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Atomic Owner decision on businesses/{businessId}/reassignRequests/{requestId}.
 * - APPROVE: replaces assignedToUid/assignedToEmpCode/assignedToRole on tasks/{taskId} inside runTransaction (never arrayUnion!).
 * - REJECT: marks reassignRequests/{requestId} rejected and leaves tasks/{taskId} completely untouched.
 */
export async function resolveReassignmentRequest(
  businessId: string,
  requestId: string,
  decision: 'approve' | 'reject',
  ownerUid: string,
  ownerName = 'Owner',
  decisionNote = '',
): Promise<{
  taskCode: string;
  fromEmpCode: string;
  toEmpCode: string;
  status: 'approved' | 'rejected';
  toastTitle: string;
}> {
  const reqRef = doc(db, `businesses/${businessId}/reassignRequests`, requestId);
  const cleanNote = (decisionNote || '').trim().slice(0, 1000);

  if (decision === 'reject') {
    let taskCode = '';
    let fromEmpCode = '';
    let toEmpCode = '';
    let requestedByUid = '';

    try {
      await runTransaction(db, async (tx) => {
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists()) {
          throw new Error('Reassignment request not found.');
        }
        const reqData = reqSnap.data() as ReassignRequest;
        if (reqData.status !== 'pending') {
          throw new Error(`This request was already ${reqData.status}.`);
        }

        taskCode = normalizeCode(reqData.taskCode);
        fromEmpCode = reqData.fromEmpCode ? normalizeCode(reqData.fromEmpCode) : 'ALL';
        toEmpCode = normalizeCode(reqData.toEmpCode);
        requestedByUid = reqData.requestedByUid;

        tx.update(reqRef, {
          status: 'rejected',
          resolvedByUid: ownerUid,
          resolvedAt: serverTimestamp(),
          decisionNote: cleanNote,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error) {
      if (error instanceof Error && (error.message.includes('not found') || error.message.includes('already'))) {
        throw error;
      }
      handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/reassignRequests/${requestId}`);
    }

    try {
      const logId = generateDocId('log');
      await setDoc(doc(db, `businesses/${businessId}/activityLogs`, logId), {
        id: logId,
        businessId,
        actorUid: ownerUid,
        actorName: ownerName.slice(0, 120),
        actorRole: 'owner',
        action: 'reassign_rejected',
        detail: `Rejected reassign request for ${taskCode} — remains with ${fromEmpCode}`,
        targetType: 'approval',
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-fatal
    }

    if (requestedByUid) {
      try {
        const notifId = generateDocId('ntf');
        await setDoc(doc(db, `businesses/${businessId}/notifications`, notifId), {
          id: notifId,
          businessId,
          recipientUid: requestedByUid,
          title: `${taskCode} reassign rejected`,
          body: cleanNote || `${taskCode} remains with ${fromEmpCode}.`,
          type: 'approval',
          read: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // non-fatal
      }
    }

    return {
      taskCode,
      fromEmpCode,
      toEmpCode,
      status: 'rejected',
      toastTitle: `Reassign request rejected — ${taskCode} remains with ${fromEmpCode}`,
    };
  }

  // --- APPROVE: Look up target employee by normalized toEmpCode BEFORE transaction (queries cannot run inside tx) ---
  let preloadedReq: ReassignRequest | null = null;
  try {
    const snap = await getDocs(query(collection(db, `businesses/${businessId}/reassignRequests`), limit(200)));
    const found = snap.docs.find((d) => d.id === requestId);
    if (!found) {
      throw new Error('Reassignment request not found.');
    }
    preloadedReq = found.data() as ReassignRequest;
  } catch (error) {
    if (error instanceof Error && error.message.includes('not found')) throw error;
    handleFirestoreError(error, OperationType.GET, `businesses/${businessId}/reassignRequests/${requestId}`);
  }

  const targetEmpCode = normalizeCode(preloadedReq!.toEmpCode);
  const targetMember = await findMemberByEmpCode(businessId, targetEmpCode);
  if (!targetMember) {
    throw new Error(`No active team member found with Employee ID ${targetEmpCode}.`);
  }
  const normalizedTargetCode = normalizeCode(targetMember.employeeCode);

  let taskCode = '';
  let fromEmpCode = '';
  let prevUid: string | null = null;
  let requestedByUid = '';
  let taskTitle = '';

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('Reassignment request not found.');
      }
      const reqData = reqSnap.data() as ReassignRequest;
      if (reqData.status !== 'pending') {
        throw new Error(`This request was already ${reqData.status}.`);
      }

      const taskRef = doc(db, `businesses/${businessId}/tasks`, reqData.taskId);
      const taskSnap = await tx.get(taskRef);
      if (!taskSnap.exists()) {
        throw new Error(`Original task ${reqData.taskCode} could not be found.`);
      }
      const taskData = taskSnap.data() as Task;

      taskCode = normalizeCode(taskData.taskCode || reqData.taskCode);
      taskTitle = taskData.title || reqData.taskTitle || taskCode;
      prevUid = taskData.assignedToUid ?? reqData.fromUid ?? null;
      fromEmpCode =
        (taskData.assignedToEmpCode ? normalizeCode(taskData.assignedToEmpCode) : '') ||
        (reqData.fromEmpCode ? normalizeCode(reqData.fromEmpCode) : '') ||
        'ALL';
      requestedByUid = reqData.requestedByUid;

      // STRICT REPLACE on tasks/{taskId} — NEVER append with arrayUnion!
      const taskUpdate: Record<string, unknown> = {
        assignedToUid: targetMember.uid,
        assignedToEmpCode: normalizedTargetCode,
        assignedToName: (targetMember.displayName || 'Team Member').slice(0, 120),
        assignedToAvatar: targetMember.photoURL || null,
        assignedToRole: targetMember.role,
        targetType: 'single',
        broadcastAll: false,
        assignedTo: targetMember.uid,
        targetEmployeeCode: normalizedTargetCode,
        assignedToUids: [targetMember.uid],
        assignedToEmployeeCodes: [normalizedTargetCode],
        assignedToNames: [(targetMember.displayName || 'Team Member').slice(0, 120)],
        reassignedAt: serverTimestamp(),
        lastApprovedByUid: ownerUid,
        approvedByUid: ownerUid,
        approvedBy: ownerUid,
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      // Preserve original owner-assigned fields if missing on a legacy task
      if (taskData.originalAssigneeUid === undefined && prevUid) {
        taskUpdate.originalAssigneeUid = prevUid;
      }
      if (taskData.originalAssigneeEmpCode === undefined && fromEmpCode && fromEmpCode !== 'ALL') {
        taskUpdate.originalAssigneeEmpCode = fromEmpCode;
      }

      tx.update(taskRef, stripUndefined(taskUpdate));
      tx.update(reqRef, {
        status: 'approved',
        toUid: targetMember.uid,
        toEmpCode: normalizedTargetCode,
        toName: targetMember.displayName.slice(0, 120),
        resolvedByUid: ownerUid,
        resolvedAt: serverTimestamp(),
        decisionNote: cleanNote,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('not found') || error.message.includes('already'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/reassignRequests/${requestId}`);
  }

  // Activity log + notifications (best-effort after atomic commit)
  try {
    const logId = generateDocId('log');
    await setDoc(doc(db, `businesses/${businessId}/activityLogs`, logId), {
      id: logId,
      businessId,
      actorUid: ownerUid,
      actorName: ownerName.slice(0, 120),
      actorRole: 'owner',
      action: 'task_reassigned',
      detail: `${taskCode} moved from ${fromEmpCode} to ${normalizedTargetCode} (${targetMember.displayName})`,
      targetType: 'approval',
      createdAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }

  try {
    const n1 = generateDocId('ntf');
    await setDoc(doc(db, `businesses/${businessId}/notifications`, n1), {
      id: n1,
      businessId,
      recipientUid: targetMember.uid,
      title: `Assigned ${taskCode}`,
      body: `${taskTitle} has been reassigned to you.`,
      type: 'task',
      read: false,
      createdAt: serverTimestamp(),
    });
    if (prevUid && prevUid !== targetMember.uid) {
      const n2 = generateDocId('ntf');
      await setDoc(doc(db, `businesses/${businessId}/notifications`, n2), {
        id: n2,
        businessId,
        recipientUid: prevUid,
        title: `${taskCode} reassigned`,
        body: `Moved from ${fromEmpCode} to ${normalizedTargetCode} by Owner.`,
        type: 'task',
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    if (requestedByUid) {
      const n3 = generateDocId('ntf');
      await setDoc(doc(db, `businesses/${businessId}/notifications`, n3), {
        id: n3,
        businessId,
        recipientUid: requestedByUid,
        title: `${taskCode} reassignment approved`,
        body: cleanNote || `Moved from ${fromEmpCode} to ${normalizedTargetCode}.`,
        type: 'approval',
        read: false,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // non-fatal
  }

  return {
    taskCode,
    fromEmpCode,
    toEmpCode: normalizedTargetCode,
    status: 'approved',
    toastTitle: `${taskCode} moved from ${fromEmpCode} to ${normalizedTargetCode}`,
  };
}
