export type Role = 'ADMIN' | 'RESIDENT' | 'GUARD' | 'STAFF' | 'COMMITTEE';

export type ComplaintCategory =
  | 'UNCATEGORISED'
  | 'PLUMBING'
  | 'ELECTRICAL'
  | 'LIFT_ELEVATOR'
  | 'HOUSEKEEPING'
  | 'PARKING_SECURITY'
  | 'AMENITIES'
  | 'BILLING_ADMIN';

export type ComplaintUrgency = 'LOW' | 'MEDIUM' | 'HIGH';

export type ComplaintStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

export type SummaryPeriod = 'TODAY' | 'WEEK' | 'MONTH';

export const COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'UNCATEGORISED',
  'PLUMBING',
  'ELECTRICAL',
  'LIFT_ELEVATOR',
  'HOUSEKEEPING',
  'PARKING_SECURITY',
  'AMENITIES',
  'BILLING_ADMIN',
];

export const RESIDENT_COMPLAINT_CATEGORIES: ComplaintCategory[] = COMPLAINT_CATEGORIES.filter(
  (c) => c !== 'UNCATEGORISED'
);

export const COMPLAINT_URGENCIES: ComplaintUrgency[] = ['LOW', 'MEDIUM', 'HIGH'];

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

export function urgencyBadgeClass(urgency: ComplaintUrgency): string {
  switch (urgency) {
    case 'HIGH':
      return 'bg-red-50 text-red-800';
    case 'MEDIUM':
      return 'bg-amber-50 text-amber-800';
    case 'LOW':
      return 'bg-slate-100 text-slate-700';
  }
}

export function allowedNextStatuses(current: ComplaintStatus): ComplaintStatus[] {
  switch (current) {
    case 'OPEN':
      return ['OPEN', 'IN_PROGRESS'];
    case 'IN_PROGRESS':
      return ['IN_PROGRESS', 'RESOLVED'];
    case 'RESOLVED':
      return ['RESOLVED', 'IN_PROGRESS', 'CLOSED'];
    case 'CLOSED':
      return ['CLOSED'];
  }
}

export interface UserSummary {
  id: number;
  communityId: number;
  email: string;
  fullName: string;
  role: Role;
  flatIds: number[];
  flatLabels: string[];
}

export interface LoginResponse {
  accessToken: string;
  tokenType: string;
  expiresInSeconds: number;
  user: UserSummary;
}

export interface ComplaintDto {
  id: number;
  communityId: number;
  flatId: number;
  flatLabel: string;
  createdByUserId: number;
  createdByName: string;
  title: string;
  description: string | null;
  locationZone: string;
  category: ComplaintCategory;
  urgency: ComplaintUrgency;
  status: ComplaintStatus;
  resolutionNotes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintSummaryDto {
  period: SummaryPeriod;
  timezone: string;
  periodStart: string;
  generatedAt: string;
  totalCount: number;
  byCategory: Record<string, number>;
  byStatus: Record<string, number>;
  byUrgency: Record<string, number>;
  openCount: number;
  openIssues: ComplaintDto[];
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface ApiErrorResponse {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
  correlationId: string;
  fieldErrors?: Array<{ field: string; message: string }>;
}

export type VisitorStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED_NO_REPLY';

export type VisitorDecision = 'APPROVE' | 'REJECT';

export interface FlatOption {
  id: number;
  towerCode: string;
  flatNumber: string;
  label: string;
}

export interface VisitorDto {
  id: number;
  communityId: number;
  flatId: number;
  flatLabel: string;
  visitorName: string;
  purpose: string;
  status: VisitorStatus;
  expiresAt: string;
  decidedAt: string | null;
  expiredAt: string | null;
  actionHint: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface VisitorEventEnvelope {
  eventId: string;
  eventType: string;
  version: number;
  occurredAt: string;
  payload: VisitorDto;
}

export function visitorStatusLabel(status: VisitorStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Waiting';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    case 'EXPIRED_NO_REPLY':
      return 'Expired';
  }
}

export function visitorStatusBadgeClass(status: VisitorStatus): string {
  switch (status) {
    case 'PENDING':
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    case 'APPROVED':
      return 'bg-emerald-50 text-emerald-800 border border-emerald-200';
    case 'REJECTED':
      return 'bg-red-50 text-red-800 border border-red-200';
    case 'EXPIRED_NO_REPLY':
      return 'bg-rose-100 text-rose-800 border border-rose-200';
  }
}

export function formatRemainingSeconds(expiresAtIso: string, nowMs: number): string {
  const diffSeconds = Math.ceil((Date.parse(expiresAtIso) - nowMs) / 1000);
  if (!Number.isFinite(diffSeconds) || diffSeconds <= 0) {
    return 'Expiring soon';
  }
  const mins = Math.floor(diffSeconds / 60);
  const secs = diffSeconds % 60;
  return `Expires in ${mins}:${String(secs).padStart(2, '0')}`;
}

export type NotificationType =
  | 'COMPLAINT_CREATED'
  | 'COMPLAINT_STATUS_CHANGED'
  | 'COMPLAINT_OVERDUE_REMINDER'
  | 'VISITOR_REQUESTED';

export type NotificationReferenceType = 'COMPLAINT' | 'VISITOR';

export interface NotificationDto {
  id: number;
  type: NotificationType;
  title: string;
  message: string;
  referenceType: NotificationReferenceType | null;
  referenceId: number | null;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface UnreadCountDto {
  unreadCount: number;
}

export interface MarkAllReadResponse {
  markedReadCount: number;
  unreadCount: number;
}

export interface NotificationEventEnvelope {
  eventId: string;
  eventType: string;
  version: number;
  occurredAt: string;
  notification: NotificationDto;
  unreadCount: number;
}

export type AnnouncementCategory = 'GENERAL' | 'MAINTENANCE' | 'MEETING' | 'EMERGENCY';

export const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  'GENERAL',
  'MAINTENANCE',
  'MEETING',
  'EMERGENCY',
];

export interface AnnouncementDto {
  id: number;
  communityId: number;
  title: string;
  body: string;
  category: AnnouncementCategory;
  postedByName: string;
  createdAt: string;
}

export function announcementCategoryLabel(category: AnnouncementCategory): string {
  switch (category) {
    case 'GENERAL':
      return 'General';
    case 'MAINTENANCE':
      return 'Maintenance';
    case 'MEETING':
      return 'Meeting';
    case 'EMERGENCY':
      return 'Emergency';
  }
}

export function announcementCategoryBadgeClass(category: AnnouncementCategory): string {
  switch (category) {
    case 'EMERGENCY':
      return 'border border-rose-200 bg-rose-50 text-rose-800';
    case 'MAINTENANCE':
      return 'border border-amber-200 bg-amber-50 text-amber-800';
    case 'MEETING':
      return 'border border-blue-200 bg-blue-50 text-blue-800';
    case 'GENERAL':
      return 'border border-slate-200 bg-slate-100 text-slate-700';
  }
}

export function notificationTypeLabel(type: NotificationType): string {
  switch (type) {
    case 'COMPLAINT_CREATED':
      return 'New complaint';
    case 'COMPLAINT_STATUS_CHANGED':
      return 'Status update';
    case 'COMPLAINT_OVERDUE_REMINDER':
      return 'Overdue reminder';
    case 'VISITOR_REQUESTED':
      return 'Visitor request';
  }
}

export function formatRelativeTime(iso: string, nowMs: number = Date.now()): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) {
    return '';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - then) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(then).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const ENUM_LABELS: Record<string, string> = {
  UNCATEGORISED: 'Uncategorised',
  PLUMBING: 'Plumbing',
  ELECTRICAL: 'Electrical',
  LIFT_ELEVATOR: 'Lift / Elevator',
  HOUSEKEEPING: 'Housekeeping',
  PARKING_SECURITY: 'Parking & Security',
  AMENITIES: 'Amenities',
  BILLING_ADMIN: 'Billing & Admin',
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  EXPIRED_NO_REPLY: 'Expired',
};

export function formatEnumLabel(value: string): string {
  if (ENUM_LABELS[value]) {
    return ENUM_LABELS[value];
  }
  return value
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

export function formatDisplayText(text: string): string {
  return text.replace(/\b([A-Z]{2,}(?:_[A-Z]{2,})+)\b/g, (token) => formatEnumLabel(token));
}
