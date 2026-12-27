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
