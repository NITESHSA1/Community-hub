import type {
  AnnouncementCategory,
  AnnouncementDto,
  ApiErrorResponse,
  ComplaintCategory,
  ComplaintDto,
  ComplaintStatus,
  ComplaintSummaryDto,
  ComplaintUrgency,
  FlatOption,
  LoginResponse,
  MarkAllReadResponse,
  NotificationDto,
  PageResponse,
  SummaryPeriod,
  UnreadCountDto,
  UserSummary,
  VisitorDecision,
  VisitorDto,
  VisitorStatus,
} from './types';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(
  /\/$/,
  ''
);

export const DEFAULT_PAGE_SIZE = 20;

export class ApiError extends Error {
  status: number;
  body?: ApiErrorResponse;

  constructor(status: number, message: string, body?: ApiErrorResponse) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

async function request<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let body: ApiErrorResponse | undefined;
    let message = `Request failed (${response.status})`;
    try {
      body = (await response.json()) as ApiErrorResponse;
      if (body?.fieldErrors && body.fieldErrors.length > 0) {
        message = body.fieldErrors.map((f) => `${f.field}: ${f.message}`).join(', ');
      } else if (body?.message) {
        message = body.message;
      }
    } catch {
      // keep fallback message
    }
    throw new ApiError(response.status, message, body);
  }

  return (await response.json()) as T;
}

export function login(email: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function fetchMe(token: string, signal?: AbortSignal): Promise<UserSummary> {
  return request<UserSummary>('/api/v1/auth/me', { signal }, token);
}

export function listComplaints(
  token: string,
  filters: {
    status?: ComplaintStatus | '';
    category?: ComplaintCategory | '';
    urgency?: ComplaintUrgency | '';
    page?: number;
    size?: number;
  } = {},
  signal?: AbortSignal
): Promise<PageResponse<ComplaintDto>> {
  const params = new URLSearchParams({
    page: String(filters.page ?? 0),
    size: String(filters.size ?? DEFAULT_PAGE_SIZE),
  });
  if (filters.status) params.set('status', filters.status);
  if (filters.category) params.set('category', filters.category);
  if (filters.urgency) params.set('urgency', filters.urgency);
  return request<PageResponse<ComplaintDto>>(
    `/api/v1/complaints?${params.toString()}`,
    { signal },
    token
  );
}

export function fetchComplaintSummary(
  token: string,
  period: SummaryPeriod,
  signal?: AbortSignal
): Promise<ComplaintSummaryDto> {
  const params = new URLSearchParams({ period });
  return request<ComplaintSummaryDto>(
    `/api/v1/complaints/summary?${params.toString()}`,
    { signal },
    token
  );
}

export function createComplaint(
  token: string,
  payload: {
    flatId?: number;
    title: string;
    description?: string;
    locationZone: string;
    category: ComplaintCategory;
    urgency: ComplaintUrgency;
  },
  idempotencyKey?: string
): Promise<ComplaintDto> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return request<ComplaintDto>(
    '/api/v1/complaints',
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
    token
  );
}

export function updateComplaint(
  token: string,
  id: number,
  payload: {
    category: ComplaintCategory;
    urgency: ComplaintUrgency;
    status: ComplaintStatus;
    resolutionNotes?: string;
    version: number;
  }
): Promise<ComplaintDto> {
  return request<ComplaintDto>(
    `/api/v1/complaints/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function listFlats(token: string, signal?: AbortSignal): Promise<FlatOption[]> {
  return request<FlatOption[]>('/api/v1/flats', { signal }, token);
}

export function createVisitor(
  token: string,
  payload: {
    flatId: number;
    visitorName: string;
    purpose: string;
  },
  idempotencyKey?: string
): Promise<VisitorDto> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return request<VisitorDto>(
    '/api/v1/visitors',
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
    token
  );
}

export function listVisitors(
  token: string,
  filters: {
    status?: VisitorStatus | '';
    page?: number;
    size?: number;
  } = {},
  signal?: AbortSignal
): Promise<PageResponse<VisitorDto>> {
  const params = new URLSearchParams({
    page: String(filters.page ?? 0),
    size: String(filters.size ?? DEFAULT_PAGE_SIZE),
  });
  if (filters.status) params.set('status', filters.status);
  return request<PageResponse<VisitorDto>>(
    `/api/v1/visitors?${params.toString()}`,
    { signal },
    token
  );
}

export function decideVisitor(
  token: string,
  id: number,
  decision: VisitorDecision
): Promise<VisitorDto> {
  return request<VisitorDto>(
    `/api/v1/visitors/${id}/decision`,
    {
      method: 'PATCH',
      body: JSON.stringify({ decision }),
    },
    token
  );
}

export function listNotifications(
  token: string,
  options: { unreadOnly?: boolean; page?: number; size?: number } = {},
  signal?: AbortSignal
): Promise<PageResponse<NotificationDto>> {
  const params = new URLSearchParams({
    unreadOnly: String(options.unreadOnly ?? false),
    page: String(options.page ?? 0),
    size: String(options.size ?? DEFAULT_PAGE_SIZE),
  });
  return request<PageResponse<NotificationDto>>(
    `/api/v1/notifications?${params.toString()}`,
    { signal },
    token
  );
}

export function fetchUnreadNotificationCount(
  token: string,
  signal?: AbortSignal
): Promise<UnreadCountDto> {
  return request<UnreadCountDto>('/api/v1/notifications/unread-count', { signal }, token);
}

export function markNotificationRead(token: string, id: number): Promise<NotificationDto> {
  return request<NotificationDto>(
    `/api/v1/notifications/${id}/read`,
    {
      method: 'PATCH',
    },
    token
  );
}

export function markAllNotificationsRead(token: string): Promise<MarkAllReadResponse> {
  return request<MarkAllReadResponse>(
    '/api/v1/notifications/read-all',
    {
      method: 'POST',
    },
    token
  );
}

export function listAnnouncements(
  token: string,
  options: { page?: number; size?: number } = {},
  signal?: AbortSignal
): Promise<PageResponse<AnnouncementDto>> {
  const params = new URLSearchParams({
    page: String(options.page ?? 0),
    size: String(options.size ?? DEFAULT_PAGE_SIZE),
  });
  return request<PageResponse<AnnouncementDto>>(
    `/api/v1/announcements?${params.toString()}`,
    { signal },
    token
  );
}

export function createAnnouncement(
  token: string,
  payload: {
    title: string;
    body: string;
    category: AnnouncementCategory;
  },
  idempotencyKey?: string
): Promise<AnnouncementDto> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  return request<AnnouncementDto>(
    '/api/v1/announcements',
    {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    },
    token
  );
}
