import {
  arrayUnion,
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
  auth,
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
  stripUndefined,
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

  const businessInviteData = {
    token: inviteCode,
    businessId,
    businessName: cleanName,
    role: 'employee' as const,
    createdBy: uid,
    active: true,
    createdAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'businesses', businessId), businessData);
    batch.set(doc(db, `businesses/${businessId}/members`, uid), ownerMemberData);
    batch.set(doc(db, `users/${uid}/memberships`, businessId), membershipData);
    batch.set(doc(db, 'inviteCodes', inviteCode), inviteData);
    batch.set(doc(db, `businesses/${businessId}/invites`, inviteCode), businessInviteData);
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
    throw new Error('This invite link has been revoked or is no longer active.');
  }

  // Cross-check the business-scoped invite token document if it exists
  try {
    const bizInviteSnap = await getDoc(
      doc(db, `businesses/${invite.businessId}/invites`, code),
    );
    if (bizInviteSnap.exists()) {
      const bizInvite = bizInviteSnap.data() as { active?: boolean };
      if (bizInvite.active === false) {
        throw new Error('This invite link has been revoked by the workspace owner.');
      }
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('revoked')) {
      throw error;
    }
    // Fall back to inviteCodes lookup if subcollection doc isn't present on legacy workspaces
  }

  const uid = firebaseUser.uid;
  const businessId = invite.businessId;
  const num = 1000 + Math.floor(Math.random() * 9000);
  const empCode = role === 'employee' ? `EMP-${num}` : generateEmployeeCode(role, Math.floor(Math.random() * 80));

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

export async function ensureActiveInviteToken(
  business: Business,
  actor: Member,
): Promise<string> {
  const token = business.inviteCode.trim().toUpperCase();
  try {
    const snap = await getDoc(doc(db, `businesses/${business.id}/invites`, token));
    if (!snap.exists()) {
      await setDoc(doc(db, `businesses/${business.id}/invites`, token), {
        token,
        businessId: business.id,
        businessName: business.name,
        role: 'employee',
        createdBy: actor.uid,
        active: true,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal backfill for legacy workspaces
  }
  return token;
}

export async function regenerateInviteCode(
  business: Business,
  actor: Member,
): Promise<string> {
  const nextCode = generateInviteCode();
  try {
    const batch = writeBatch(db);
    // Create new top-level lookup and business-scoped invite token
    batch.set(doc(db, 'inviteCodes', nextCode), {
      code: nextCode,
      businessId: business.id,
      businessName: business.name,
      ownerUid: business.ownerUid,
      active: true,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, `businesses/${business.id}/invites`, nextCode), {
      token: nextCode,
      businessId: business.id,
      businessName: business.name,
      role: 'employee',
      createdBy: actor.uid,
      active: true,
      createdAt: serverTimestamp(),
    });
    // Revoke previous top-level invite code
    batch.update(doc(db, 'inviteCodes', business.inviteCode), {
      active: false,
      businessName: business.name,
    });
    // Update business pointer
    batch.update(doc(db, 'businesses', business.id), {
      inviteCode: nextCode,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    // Best-effort revoke old business-scoped invite doc (may not exist on legacy workspaces)
    try {
      await updateDoc(doc(db, `businesses/${business.id}/invites`, business.inviteCode), {
        active: false,
        businessName: business.name,
      });
    } catch {
      // ignore missing legacy doc
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${business.id}`);
  }

  await logActivity(business.id, {
    uid: actor.uid,
    name: actor.displayName,
    role: actor.role,
    action: 'Invite link regenerated',
    detail: `Revoked ${business.inviteCode} and created new invite token ${nextCode}`,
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
    deadline?: string | null;
    assignedToUids: string[];
    broadcastAll?: boolean;
    targetEmployeeCode?: string;
    attachments?: TaskAttachment[];
  },
  members?: Member[],
): Promise<Task> {
  const id = generateDocId('tsk');
  const taskPath = `businesses/${businessId}/tasks/${id}`;
  const currentUser = auth.currentUser;
  if (!currentUser) {
    console.error('[createOwnerTask] Unauthenticated write blocked:', {
      path: taskPath,
      operation: OperationType.CREATE,
      authUid: null,
      businessId,
    });
    throw new Error('You must be signed in to assign a task.');
  }
  const authUid = currentUser.uid;
  const emailVerified = currentUser.emailVerified;

  // Verify businessId matches an actual businesses/{id} document owned by auth.currentUser.uid
  const businessPath = `businesses/${businessId}`;
  let verifiedBusinessId = businessId;
  let documentOwnerUid: string | null = null;
  try {
    const bizSnap = await getDoc(doc(db, 'businesses', businessId));
    if (!bizSnap.exists()) {
      console.error('[createOwnerTask] Business document not found:', {
        path: businessPath,
        operation: OperationType.GET,
        authUid,
        emailVerified,
        businessId,
      });
      const ownedSnap = await getDocs(
        query(collection(db, 'businesses'), where('ownerUid', '==', authUid), limit(20)),
      );
      const owned = ownedSnap.docs.map((d) => d.data() as Business);
      if (owned.length > 0) {
        console.error('[createOwnerTask] User owns different businessId:', {
          passedBusinessId: businessId,
          actualOwnedBusinessId: owned[0].id,
          authUid,
        });
        throw new Error(
          `Workspace mismatch: "${businessId}" was not found. Your owned workspace is "${owned[0].id}". Please sign out and sign back in.`,
        );
      }
      throw new Error(`Workspace "${businessId}" could not be found.`);
    }

    documentOwnerUid = (bizSnap.data() as Business).ownerUid || null;
    if (documentOwnerUid !== authUid) {
      console.error('[createOwnerTask] Business ownerUid mismatch:', {
        path: businessPath,
        operation: OperationType.GET,
        authUid,
        emailVerified,
        businessId,
        documentOwnerUid,
      });
      const ownedSnap = await getDocs(
        query(collection(db, 'businesses'), where('ownerUid', '==', authUid), limit(20)),
      );
      const owned = ownedSnap.docs.map((d) => d.data() as Business);
      if (owned.length > 0) {
        console.error('[createOwnerTask] Actual owned business found:', {
          passedBusinessId: businessId,
          actualOwnedBusinessId: owned[0].id,
          documentOwnerUid,
          authUid,
        });
        throw new Error(
          `Permission denied: active workspace "${businessId}" is owned by "${documentOwnerUid}", not your account "${authUid}". Your owned workspace is "${owned[0].id}".`,
        );
      }
      throw new Error(
        `Permission denied: only the workspace owner (${documentOwnerUid}) can assign tasks directly.`,
      );
    }
    verifiedBusinessId = bizSnap.id;
  } catch (verifyErr) {
    if (
      verifyErr instanceof Error &&
      (verifyErr.message.includes('Workspace') || verifyErr.message.includes('Permission denied'))
    ) {
      throw verifyErr;
    }
    console.error('[createOwnerTask] Failed to verify business ownership:', {
      path: businessPath,
      operation: OperationType.GET,
      authUid,
      emailVerified,
      error: verifyErr,
    });
    handleFirestoreError(verifyErr, OperationType.GET, businessPath);
  }

  const verifiedTaskPath = `businesses/${verifiedBusinessId}/tasks/${id}`;
  const taskCode = generateTaskCode();
  const cleanEmpCode = (payload.targetEmployeeCode || '').trim().toUpperCase().slice(0, 24);
  const requestedUid =
    !payload.broadcastAll && payload.assignedToUids.length > 0 ? payload.assignedToUids[0] : '';

  // Resolve target member from passed list or Firestore members collection
  let targetMember: Member | null = null;
  if (!payload.broadcastAll && (cleanEmpCode || requestedUid)) {
    const membersPath = `businesses/${verifiedBusinessId}/members`;
    const pool: Member[] =
      members && members.length > 0
        ? members
        : await getDocs(query(collection(db, membersPath), limit(200)))
            .then((snap) => snap.docs.map((d) => d.data() as Member))
            .catch((err) => {
              console.error('[createOwnerTask] Members lookup failed:', {
                path: membersPath,
                operation: OperationType.LIST,
                authUid,
                error: err,
              });
              return [] as Member[];
            });

    const activePool = pool.filter((m) => m.status !== 'removed');
    if (cleanEmpCode) {
      targetMember =
        activePool.find((m) => (m.employeeCode || '').trim().toUpperCase() === cleanEmpCode) || null;
      if (!targetMember) {
        throw new Error(`No active team member found with Employee ID ${cleanEmpCode}.`);
      }
    } else if (requestedUid) {
      targetMember = activePool.find((m) => m.uid === requestedUid) || null;
      if (!targetMember) {
        throw new Error('Selected team member could not be found in this workspace.');
      }
    }
  }

  const isSingle = Boolean(targetMember);
  const targetType: 'single' | 'all' = isSingle ? 'single' : 'all';
  const assignedToUid = targetMember ? targetMember.uid : null;
  const assignedToEmpCode = targetMember
    ? (targetMember.employeeCode || '').trim().toUpperCase().slice(0, 24)
    : 'ALL';
  const assignedToName = targetMember
    ? (targetMember.displayName || 'Team Member').trim().slice(0, 120) || 'Team Member'
    : 'All Employees';
  const assignedToAvatar =
    targetMember &&
    typeof targetMember.photoURL === 'string' &&
    targetMember.photoURL.length > 0 &&
    targetMember.photoURL.length <= 1000
      ? targetMember.photoURL
      : null;
  const assignedToRole: 'owner' | 'manager' | 'employee' | 'all' = targetMember
    ? targetMember.role
    : 'all';
  const normalizedDeadline =
    payload.deadline && payload.deadline.trim() ? payload.deadline.trim().slice(0, 40) : null;
  const cleanStartDate =
    ((payload.startDate && payload.startDate.trim()) || todayIso()).slice(0, 40);
  const cleanOwnerName = (owner.displayName || currentUser.displayName || 'Owner')
    .trim()
    .slice(0, 120);

  const taskData = {
    id,
    businessId: verifiedBusinessId,
    taskCode,
    title: payload.title.trim().slice(0, 200),
    description: (payload.description || '').trim().slice(0, 10000),
    priority: payload.priority,
    status: 'pending' as TaskStatus,
    approvalStatus: 'approved' as const,
    assignmentType: 'owner_direct' as const,
    targetEmployeeCode: isSingle ? assignedToEmpCode : '',
    targetType,
    assignedTo: isSingle && assignedToUid ? assignedToUid : 'ALL',
    assignedToUid,
    assignedToEmpCode,
    assignedToName,
    assignedToAvatar,
    assignedToRole,
    broadcastAll: !isSingle,
    assignedToUids: isSingle && assignedToUid ? [assignedToUid] : [],
    assignedToEmployeeCodes: isSingle ? [assignedToEmpCode] : [],
    assignedToNames: [assignedToName],
    originalAssigneeUid: assignedToUid,
    originalAssigneeEmpCode: assignedToEmpCode,
    originalEmployeeCode: isSingle ? assignedToEmpCode : '',
    lastApprovedByUid: authUid,
    createdByUid: authUid,
    createdByName: cleanOwnerName,
    createdByRole: 'owner' as UserRole,
    approvedByUid: authUid,
    approvedBy: authUid,
    approvedAt: serverTimestamp(),
    startDate: cleanStartDate,
    deadline: normalizedDeadline,
    progress: 0,
    attachments: (payload.attachments || []).slice(0, 20),
    proofOfWork: [],
    rating: 0,
    reviewNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // PRIMARY WRITE: write directly to businesses/{verifiedBusinessId}/tasks/{id} FIRST
  const sanitizedPayload = stripUndefined(taskData);
  try {
    await setDoc(doc(db, `businesses/${verifiedBusinessId}/tasks`, id), sanitizedPayload);
  } catch (error) {
    console.error('[createOwnerTask] Primary task write failed:', {
      path: verifiedTaskPath,
      operation: OperationType.CREATE,
      authUid,
      emailVerified,
      businessId: verifiedBusinessId,
      documentOwnerUid,
      createdByUid: taskData.createdByUid,
      createdByRole: taskData.createdByRole,
      targetEmpCode: assignedToEmpCode,
      payloadKeys: Object.keys(sanitizedPayload),
      error,
    });
    handleFirestoreError(error, OperationType.CREATE, verifiedTaskPath);
  }

  // SECONDARY WRITE 1 (isolated, non-fatal): activityLogs
  try {
    await logActivity(verifiedBusinessId, {
      uid: authUid,
      name: cleanOwnerName,
      role: 'owner',
      action: 'Task created',
      detail: `Issued ${taskCode} — ${taskData.title}`,
      targetType: 'task',
    });
  } catch (err) {
    console.error('[createOwnerTask] Secondary activityLogs write failed (non-fatal):', {
      path: `businesses/${verifiedBusinessId}/activityLogs`,
      operation: OperationType.CREATE,
      authUid,
      error: err,
    });
  }

  // SECONDARY WRITE 2 (isolated, non-fatal): notifications
  try {
    if (!isSingle || !assignedToUid) {
      await createNotification(
        verifiedBusinessId,
        'all',
        `New task ${taskCode}`,
        taskData.title,
        'task',
      );
    } else {
      await createNotification(
        verifiedBusinessId,
        assignedToUid,
        `Assigned ${taskCode}`,
        taskData.title,
        'task',
      );
    }
  } catch (err) {
    console.error('[createOwnerTask] Secondary notifications write failed (non-fatal):', {
      path: `businesses/${verifiedBusinessId}/notifications`,
      operation: OperationType.CREATE,
      authUid,
      error: err,
    });
  }

  return {
    ...taskData,
    approvedAt: new Date().toISOString(),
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
    taskCode: sourceTask.taskCode.trim().toUpperCase(),
    title: sourceTask.title.slice(0, 200),
    description: (payload.note ? `${sourceTask.description}\n\nManager note: ${payload.note}` : sourceTask.description).slice(0, 10000),
    priority: sourceTask.priority,
    status: 'pending_owner_approval' as TaskStatus,
    approvalStatus: 'pending_owner_approval' as const,
    assignmentType: broadcastAll ? ('manager_request_all' as const) : ('manager_request_specific' as const),
    targetEmployeeCode: cleanEmpCode,
    targetType: broadcastAll ? ('all' as const) : ('single' as const),
    assignedTo: broadcastAll ? 'ALL' : (targetUids[0] || ''),
    broadcastAll,
    assignedToUids: targetUids,
    assignedToEmployeeCodes: cleanEmpCode ? [cleanEmpCode] : [],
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

/**
 * Approval-gated reassignment request from Manager Oversight view.
 * Does NOT modify the source task until Owner explicitly clicks APPROVE.
 */
export async function submitManagerReassignRequest(
  businessId: string,
  manager: Member,
  payload: {
    sourceTask: Task;
    currentEmployeeCode: string;
    currentAssigneeName: string;
    proposedEmployeeCode: string;
    note?: string;
  },
  members: Member[],
): Promise<Task> {
  const cleanProposedCode = payload.proposedEmployeeCode.trim().toUpperCase();
  if (!cleanProposedCode) {
    throw new Error('Enter the proposed new Employee ID (e.g. EMP-104).');
  }

  const activeMembers = members.filter((m) => m.status !== 'removed' && m.role !== 'owner');
  const targetMember = activeMembers.find(
    (m) => (m.employeeCode || '').trim().toUpperCase() === cleanProposedCode,
  );
  if (!targetMember) {
    throw new Error(`No active team member found with ID ${cleanProposedCode}.`);
  }

  const cleanCurrentCode = (payload.currentEmployeeCode || '').trim().toUpperCase();
  if (
    !payload.sourceTask.broadcastAll &&
    cleanCurrentCode &&
    cleanProposedCode === cleanCurrentCode
  ) {
    throw new Error(`${payload.sourceTask.taskCode} is already assigned to ${cleanCurrentCode}.`);
  }

  const id = generateDocId('rsg');
  const cleanTaskCode = payload.sourceTask.taskCode.trim().toUpperCase();
  const cleanNote = (payload.note || '').trim().slice(0, 1000);

  const reqData = {
    id,
    businessId,
    taskCode: cleanTaskCode,
    title: payload.sourceTask.title.slice(0, 200),
    description: (cleanNote || `Request to move ${cleanTaskCode} from ${cleanCurrentCode || 'All employees'} to ${cleanProposedCode} (${targetMember.displayName}).`).slice(0, 10000),
    priority: payload.sourceTask.priority,
    status: 'pending_owner_approval' as TaskStatus,
    approvalStatus: 'pending_owner_approval' as const,
    assignmentType: 'reassign_request' as const,
    targetEmployeeCode: cleanProposedCode,
    targetType: 'single' as const,
    assignedTo: targetMember.uid,
    broadcastAll: false,
    assignedToUids: [targetMember.uid],
    assignedToEmployeeCodes: [cleanProposedCode],
    assignedToNames: [targetMember.displayName],
    originalAssigneeUid: payload.sourceTask.originalAssigneeUid || (payload.sourceTask.assignedToUids?.[0] || ''),
    originalEmployeeCode: payload.sourceTask.originalEmployeeCode || cleanCurrentCode,
    sourceTaskId: payload.sourceTask.id,
    currentEmployeeCode: cleanCurrentCode || 'ALL',
    currentAssigneeName: (payload.currentAssigneeName || 'All employees').slice(0, 120),
    proposedEmployeeCode: cleanProposedCode,
    proposedAssigneeUid: targetMember.uid,
    proposedAssigneeName: targetMember.displayName.slice(0, 120),
    reassignmentNote: cleanNote,
    createdByUid: manager.uid,
    createdByName: manager.displayName,
    createdByRole: 'manager' as UserRole,
    approvedByUid: '',
    startDate: payload.sourceTask.startDate || todayIso(),
    deadline: payload.sourceTask.deadline || plusDaysIso(3),
    progress: payload.sourceTask.progress || 0,
    attachments: [],
    proofOfWork: [],
    rating: 0,
    reviewNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, `businesses/${businessId}/tasks`, id), reqData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}/tasks/${id}`);
  }

  await logActivity(businessId, {
    uid: manager.uid,
    name: manager.displayName,
    role: 'manager',
    action: 'Reassignment requested',
    detail: `Requested moving ${cleanTaskCode} from ${cleanCurrentCode || 'ALL'} to ${cleanProposedCode} (${targetMember.displayName})`,
    targetType: 'approval',
  });

  const owner = members.find((m) => m.role === 'owner');
  if (owner) {
    await createNotification(
      businessId,
      owner.uid,
      `Reassign request · ${cleanTaskCode}`,
      `${manager.displayName} wants to move ${cleanTaskCode} from ${cleanCurrentCode || 'All'} to ${cleanProposedCode}`,
      'approval',
    );
  }

  return {
    ...reqData,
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
): Promise<{
  deliveredLabel: string;
  resolvedUids: string[];
  resolvedCodes: string[];
  toastTitle: string;
}> {
  const cleanTaskCode = (task.taskCode || '').trim().toUpperCase();

  // --- Dedicated strict Approve vs Reject flow for Manager Reassign Requests ---
  if (task.assignmentType === 'reassign_request') {
    const fromCode = (
      task.currentEmployeeCode ||
      task.originalEmployeeCode ||
      'original assignee'
    ).trim().toUpperCase();
    const proposedCode = (
      task.proposedEmployeeCode ||
      task.targetEmployeeCode ||
      ''
    ).trim().toUpperCase();

    if (decision === 'reject') {
      try {
        await updateDoc(doc(db, `businesses/${businessId}/tasks`, task.id), {
          status: 'rejected',
          approvalStatus: 'rejected',
          approvedByUid: owner.uid,
          approvedBy: owner.uid,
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
        action: 'Reassign rejected',
        detail: `Rejected reassign request for ${cleanTaskCode} — remains with ${fromCode}`,
        targetType: 'approval',
      });

      await createNotification(
        businessId,
        task.createdByUid,
        `${cleanTaskCode} reassign rejected`,
        reviewNote || `${cleanTaskCode} remains with ${fromCode}.`,
        'approval',
      );

      return {
        deliveredLabel: fromCode,
        resolvedUids: [],
        resolvedCodes: [],
        toastTitle: `Reassign request rejected — ${cleanTaskCode} remains with ${fromCode}`,
      };
    }

    // APPROVE reassign_request: resolve live target employee & canonical source task
    if (!proposedCode) {
      throw new Error(`Missing proposed Employee ID on reassign request for ${cleanTaskCode}.`);
    }

    const membersSnap = await getDocs(
      query(collection(db, `businesses/${businessId}/members`), limit(200)),
    );
    const activeMembers = membersSnap.docs
      .map((d) => d.data() as Member)
      .filter((m) => m.status !== 'removed');

    const newEmployee = activeMembers.find(
      (m) => (m.employeeCode || '').trim().toUpperCase() === proposedCode,
    );
    if (!newEmployee) {
      throw new Error(`No active member found with Employee ID ${proposedCode}.`);
    }

    // Locate canonical source task by sourceTaskId first, falling back to owner_direct match by taskCode
    let sourceDocId = task.sourceTaskId || '';
    let sourceTaskData: Task | null = null;
    if (sourceDocId) {
      const snap = await getDoc(doc(db, `businesses/${businessId}/tasks`, sourceDocId));
      if (snap.exists()) {
        sourceTaskData = snap.data() as Task;
      } else {
        sourceDocId = '';
      }
    }
    if (!sourceDocId) {
      const tasksSnap = await getDocs(
        query(collection(db, `businesses/${businessId}/tasks`), limit(200)),
      );
      const found = tasksSnap.docs.find((d) => {
        const data = d.data() as Task;
        return (
          data.assignmentType === 'owner_direct' &&
          (data.taskCode || '').trim().toUpperCase() === cleanTaskCode
        );
      });
      if (!found) {
        throw new Error(`Original task ${cleanTaskCode} could not be found.`);
      }
      sourceDocId = found.id;
      sourceTaskData = found.data() as Task;
    }

    const newEmpCode = (newEmployee.employeeCode || proposedCode).trim().toUpperCase();
    const prevUids = sourceTaskData?.assignedToUids || [];
    const displayFromCode =
      fromCode ||
      sourceTaskData?.assignedToEmployeeCodes?.[0] ||
      sourceTaskData?.originalEmployeeCode ||
      'unassigned';

    // Atomically REPLACE assignee fields on the canonical task (never append with arrayUnion)
    try {
      const batch = writeBatch(db);
      const requestRef = doc(db, `businesses/${businessId}/tasks`, task.id);
      batch.update(requestRef, {
        status: 'completed',
        approvalStatus: 'approved',
        approvedAt: serverTimestamp(),
        approvedBy: owner.uid,
        approvedByUid: owner.uid,
        reviewNote: reviewNote.slice(0, 1000),
        updatedAt: serverTimestamp(),
      });

      const sourceUpdate: Record<string, unknown> = {
        assignedToUids: [newEmployee.uid],
        assignedToEmployeeCodes: [newEmpCode],
        assignedToNames: [newEmployee.displayName],
        assignedTo: newEmployee.uid,
        targetEmployeeCode: newEmpCode,
        targetType: 'single',
        broadcastAll: false,
        approvalStatus: 'approved',
        approvedAt: serverTimestamp(),
        approvedBy: owner.uid,
        approvedByUid: owner.uid,
        updatedAt: serverTimestamp(),
      };
      // Preserve original owner-assigned fields if missing on a legacy task
      if (!sourceTaskData?.originalAssigneeUid && prevUids.length > 0) {
        sourceUpdate.originalAssigneeUid = prevUids[0];
      }
      if (!sourceTaskData?.originalEmployeeCode && displayFromCode && displayFromCode !== 'ALL') {
        sourceUpdate.originalEmployeeCode = displayFromCode;
      }

      batch.update(doc(db, `businesses/${businessId}/tasks`, sourceDocId), sourceUpdate);
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/tasks/${sourceDocId}`);
    }

    await logActivity(businessId, {
      uid: owner.uid,
      name: owner.displayName,
      role: 'owner',
      action: 'task_reassigned',
      detail: `${cleanTaskCode} moved from ${displayFromCode} to ${newEmpCode} (${newEmployee.displayName})`,
      targetType: 'approval',
    });

    await createNotification(
      businessId,
      newEmployee.uid,
      `Assigned ${cleanTaskCode}`,
      `${task.title} has been reassigned to you.`,
      'task',
    );
    for (const oldUid of prevUids) {
      if (oldUid && oldUid !== newEmployee.uid) {
        await createNotification(
          businessId,
          oldUid,
          `${cleanTaskCode} reassigned`,
          `Task was moved to ${newEmpCode} by the Owner.`,
          'task',
        );
      }
    }
    await createNotification(
      businessId,
      task.createdByUid,
      `${cleanTaskCode} reassignment approved`,
      reviewNote || `Moved from ${displayFromCode} to ${newEmpCode}.`,
      'approval',
    );

    return {
      deliveredLabel: newEmpCode,
      resolvedUids: [newEmployee.uid],
      resolvedCodes: [newEmpCode],
      toastTitle: `${cleanTaskCode} moved from ${displayFromCode} to ${newEmpCode}`,
    };
  }

  // --- Standard Manager Delegation Request flow ---
  if (decision === 'reject') {
    try {
      await updateDoc(doc(db, `businesses/${businessId}/tasks`, task.id), {
        status: 'rejected',
        approvalStatus: 'rejected',
        approvedByUid: owner.uid,
        approvedBy: owner.uid,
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
      action: 'Assignment rejected',
      detail: `Rejected ${task.taskCode} requested by ${task.createdByName}`,
      targetType: 'approval',
    });

    await createNotification(
      businessId,
      task.createdByUid,
      `${task.taskCode} rejected`,
      reviewNote || 'Owner rejected your assignment request.',
      'approval',
    );

    return {
      deliveredLabel: 'rejected',
      resolvedUids: [],
      resolvedCodes: [],
      toastTitle: `${cleanTaskCode} rejected`,
    };
  }

  // 1. Find matching task(s) in businesses/{businessId}/tasks by taskCode (trimmed, case-insensitive)
  const tasksSnap = await getDocs(
    query(collection(db, `businesses/${businessId}/tasks`), limit(200)),
  );
  const allTaskDocs = tasksSnap.docs.map((d) => ({
    id: d.id,
    data: d.data() as Task,
  }));
  const matchingByCode = allTaskDocs.filter(
    (entry) => (entry.data.taskCode || '').trim().toUpperCase() === cleanTaskCode,
  );
  if (matchingByCode.length === 0) {
    throw new Error(`No matching task found with code ${cleanTaskCode}.`);
  }

  // 2. Resolve live target recipients from businesses/{businessId}/members
  const membersSnap = await getDocs(
    query(collection(db, `businesses/${businessId}/members`), limit(200)),
  );
  const activeMembers = membersSnap.docs
    .map((d) => d.data() as Member)
    .filter((m) => m.status !== 'removed');

  const cleanEmpCode = (task.targetEmployeeCode || '').trim().toUpperCase();
  let targetMembers: Member[] = [];

  if (cleanEmpCode) {
    const matched = activeMembers.find(
      (m) => (m.employeeCode || '').trim().toUpperCase() === cleanEmpCode,
    );
    if (!matched) {
      throw new Error(`No active member found with Employee ID ${cleanEmpCode}.`);
    }
    targetMembers = [matched];
  } else {
    targetMembers = activeMembers.filter((m) => m.role === 'employee');
    if (targetMembers.length === 0) {
      throw new Error('No active employees found in this workspace to deliver this task to.');
    }
  }

  const resolvedUids = targetMembers.map((m) => m.uid).slice(0, 50);
  const resolvedCodes = targetMembers
    .map((m) => (m.employeeCode || '').trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 50);
  const resolvedNames = targetMembers.map((m) => m.displayName).slice(0, 50);
  const isSingle = resolvedUids.length === 1;
  const assignedToValue = isSingle ? resolvedUids[0] : 'ALL';
  const targetTypeValue = isSingle ? 'single' : 'all';
  const deliveredLabel = isSingle ? (resolvedCodes[0] || targetMembers[0].displayName) : 'all employees';

  // 3. Atomic batch update: delegation request doc + matching canonical task doc(s)
  try {
    const batch = writeBatch(db);

    const requestRef = doc(db, `businesses/${businessId}/tasks`, task.id);
    batch.update(requestRef, {
      approvalStatus: 'approved',
      status: 'pending',
      assignedToUids: arrayUnion(...resolvedUids),
      assignedToEmployeeCodes: arrayUnion(...resolvedCodes),
      assignedToNames: arrayUnion(...resolvedNames),
      assignedTo: assignedToValue,
      targetType: targetTypeValue,
      broadcastAll: !isSingle,
      approvedAt: serverTimestamp(),
      approvedBy: owner.uid,
      approvedByUid: owner.uid,
      reviewNote: reviewNote.slice(0, 1000),
      updatedAt: serverTimestamp(),
    });

    // Also update any matching owner-created canonical task with the same taskCode
    for (const entry of matchingByCode) {
      if (entry.id === task.id) continue;
      if (entry.data.assignmentType === 'owner_direct') {
        const canonicalUpdate: Record<string, unknown> = {
          approvalStatus: 'approved',
          assignedToUids: arrayUnion(...resolvedUids),
          assignedToEmployeeCodes: arrayUnion(...resolvedCodes),
          assignedToNames: arrayUnion(...resolvedNames),
          assignedTo: assignedToValue,
          targetType: targetTypeValue,
          broadcastAll: !isSingle,
          approvedAt: serverTimestamp(),
          approvedBy: owner.uid,
          approvedByUid: owner.uid,
          updatedAt: serverTimestamp(),
        };
        if (
          entry.data.status === 'pending_owner_approval' ||
          entry.data.status === 'todo'
        ) {
          canonicalUpdate.status = 'pending';
        }
        batch.update(doc(db, `businesses/${businessId}/tasks`, entry.id), canonicalUpdate);
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/tasks/${task.id}`);
  }

  await logActivity(businessId, {
    uid: owner.uid,
    name: owner.displayName,
    role: 'owner',
    action: 'Assignment approved',
    detail: `Approved ${cleanTaskCode} and delivered to ${deliveredLabel} (requested by ${task.createdByName})`,
    targetType: 'approval',
  });

  if (!isSingle) {
    await createNotification(
      businessId,
      'all',
      `New task ${cleanTaskCode}`,
      task.title,
      'task',
    );
  } else {
    for (const uid of resolvedUids.slice(0, 10)) {
      await createNotification(
        businessId,
        uid,
        `Assigned ${cleanTaskCode}`,
        task.title,
        'task',
      );
    }
  }
  await createNotification(
    businessId,
    task.createdByUid,
    `${cleanTaskCode} approved`,
    reviewNote || `Approved and delivered to ${deliveredLabel}.`,
    'approval',
  );

  return {
    deliveredLabel,
    resolvedUids,
    resolvedCodes,
    toastTitle: `${cleanTaskCode} approved and delivered to ${deliveredLabel}`,
  };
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
  members?: Member[],
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.progress !== undefined) payload.progress = Math.max(0, Math.min(100, Math.round(updates.progress)));
  if (updates.proofOfWork !== undefined) payload.proofOfWork = updates.proofOfWork.slice(0, 20);
  if (updates.rating !== undefined) payload.rating = updates.rating;
  if (updates.reviewNote !== undefined) payload.reviewNote = (updates.reviewNote || '').slice(0, 1000);

  try {
    await updateDoc(doc(db, `businesses/${businessId}/tasks`, task.id), stripUndefined(payload));
  } catch (error) {
    console.error('updateTaskProgress failed:', error);
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}/tasks/${task.id}`);
  }

  const nextProgress = updates.progress !== undefined
    ? Math.max(0, Math.min(100, Math.round(updates.progress)))
    : (task.progress || 0);
  const nextStatus = updates.status || task.status;

  try {
    await logActivity(businessId, {
      uid: actor.uid,
      name: actor.displayName,
      role: actor.role,
      action: updates.status === 'in_review' ? 'Submitted for review' : 'Task updated',
      detail: `${task.taskCode} — status: ${nextStatus} (${nextProgress}%)`,
      targetType: 'task',
    });
  } catch (err) {
    console.error('Non-fatal activity log error on updateTaskProgress:', err);
  }

  // Notify BOTH Owner and all active Managers when an Employee updates progress, adds proof, or submits for review
  if (actor.role !== 'owner' && members && members.length > 0) {
    const recipients = Array.from(
      new Set(
        members
          .filter(
            (m) =>
              m.status !== 'removed' &&
              (m.role === 'owner' || m.role === 'manager') &&
              m.uid !== actor.uid,
          )
          .map((m) => m.uid),
      ),
    );
    const notifTitle =
      updates.status === 'in_review'
        ? `${task.taskCode} submitted for review`
        : updates.proofOfWork !== undefined
          ? `${task.taskCode} proof updated`
          : `${task.taskCode} progress · ${nextProgress}%`;
    const remaining = Math.max(0, 100 - nextProgress);
    const notifBody =
      updates.proofOfWork !== undefined
        ? `${actor.displayName} (${actor.employeeCode}) added a deliverable on ${task.title}.`
        : `${actor.displayName} (${actor.employeeCode}) — ${nextProgress}% done, ${remaining}% remaining.`;

    await Promise.all(
      recipients.map((uid) =>
        createNotification(businessId, uid, notifTitle, notifBody, 'task').catch((err) =>
          console.error('Non-fatal notify error:', err),
        ),
      ),
    );
  }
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
  const path = `businesses/${businessId}/activityLogs/${id}`;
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
  } catch (err) {
    console.error('[logActivity] Non-fatal write failed:', {
      path,
      operation: OperationType.CREATE,
      authUid: auth.currentUser?.uid ?? null,
      error: err,
    });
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
  const path = `businesses/${businessId}/notifications/${id}`;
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
  } catch (err) {
    console.error('[createNotification] Non-fatal write failed:', {
      path,
      operation: OperationType.CREATE,
      authUid: auth.currentUser?.uid ?? null,
      error: err,
    });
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
