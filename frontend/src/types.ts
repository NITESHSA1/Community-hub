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
