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

export type ComplaintStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';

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

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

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
  status: ComplaintStatus;
  resolutionNotes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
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
