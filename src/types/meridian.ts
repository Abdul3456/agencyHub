export type UserRole = 'owner' | 'manager' | 'employee';

export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type TaskStatus =
  | 'draft'
  | 'todo'
  | 'pending'
  | 'in_progress'
  | 'review'
  | 'in_review'
  | 'completed'
  | 'overdue'
  | 'pending_owner_approval'
  | 'rejected';

export type ApprovalStatus = 'approved' | 'pending_owner_approval' | 'rejected' | 'none';

export type AssignmentType =
  | 'owner_direct'
  | 'manager_request_specific'
  | 'manager_request_all'
  | 'reassign_request';

export type WorkspaceTab =
  | 'overview'
  | 'team'
  | 'tasks'
  | 'approvals'
  | 'messages'
  | 'reports'
  | 'settings';

export type EmployeeTaskFilter =
  | 'my_tasks'
  | 'today'
  | 'pending'
  | 'completed'
  | 'overdue'
  | 'upcoming'
  | 'performance'
  | 'notifications';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  activeBusinessId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserMembership {
  businessId: string;
  businessName: string;
  role: UserRole;
  joinedAt?: unknown;
}

export interface Business {
  id: string;
  name: string;
  industry?: string;
  ownerUid: string;
  inviteCode: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Member {
  uid: string;
  businessId: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: UserRole;
  title: string;
  employeeCode: string;
  status: 'active' | 'removed';
  salary?: number;
  rating?: number;
  joinedAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskAttachment {
  id: string;
  name: string;
  url: string;
  type: 'image' | 'file' | 'voice' | 'link';
  size?: number;
  note?: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface Task {
  id: string;
  businessId: string;
  taskCode: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  approvalStatus?: ApprovalStatus;
  assignmentType: AssignmentType;
  targetEmployeeCode?: string;
  targetType?: 'single' | 'all';
  assignedTo?: string;
  assignedToUid?: string | null;
  assignedToEmpCode?: string | null;
  assignedToName?: string | null;
  assignedToAvatar?: string | null;
  assignedToRole?: 'owner' | 'manager' | 'employee' | 'all';
  broadcastAll: boolean;
  assignedToUids: string[];
  assignedToEmployeeCodes?: string[];
  assignedToNames?: string[];
  originalAssigneeUid?: string | null;
  originalAssigneeEmpCode?: string | null;
  originalEmployeeCode?: string;
  reassignedAt?: unknown;
  lastApprovedByUid?: string;
  sourceTaskId?: string;
  currentEmployeeCode?: string;
  currentAssigneeName?: string;
  proposedEmployeeCode?: string;
  proposedAssigneeUid?: string;
  proposedAssigneeName?: string;
  reassignmentNote?: string;
  createdByUid: string;
  createdByName: string;
  createdByRole: UserRole;
  approvedByUid?: string;
  approvedBy?: string;
  approvedAt?: unknown;
  startDate: string;
  deadline: string | null;
  progress: number;
  attachments?: TaskAttachment[];
  proofOfWork?: TaskAttachment[];
  rating?: number;
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReassignRequest {
  id: string;
  businessId: string;
  taskId: string;
  taskCode: string;
  taskTitle?: string;
  fromUid: string | null;
  fromEmpCode: string | null;
  fromName?: string;
  toUid: string | null;
  toEmpCode: string;
  toName?: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedByUid: string;
  requestedByName?: string;
  resolvedByUid?: string;
  resolvedAt?: unknown;
  decisionNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  createdAt?: unknown;
}

export interface GroupMessage {
  id: string;
  businessId: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  senderPhoto: string;
  text: string;
  type: 'text' | 'voice' | 'file';
  attachmentUrl?: string;
  attachmentName?: string;
  createdAt?: unknown;
}

export interface DirectMessage {
  id: string;
  channelId: string;
  participants: string[];
  senderUid: string;
  senderName: string;
  senderPhoto: string;
  text: string;
  createdAt?: unknown;
}

export interface ActivityLog {
  id: string;
  businessId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  detail: string;
  targetType: 'member' | 'task' | 'approval' | 'message' | 'workspace' | 'salary';
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  businessId: string;
  recipientUid: string;
  title: string;
  body: string;
  type: 'task' | 'approval' | 'message' | 'system';
  read: boolean;
  createdAt?: unknown;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: 'default' | 'success' | 'warning' | 'error';
}

export const GENERATED_AVATARS = {
  owner: '/src/assets/images/avatar_owner_portrait_1798524930628.jpg',
  managerFemale: '/src/assets/images/avatar_manager_female_1798524932651.jpg',
  managerMale: '/src/assets/images/avatar_manager_male_1798524931221.jpg',
  employee: '/src/assets/images/avatar_employee_portrait_1798524932123.jpg',
} as const;
