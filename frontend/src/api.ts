import type {
  ApiErrorResponse,
  ComplaintCategory,
  ComplaintDto,
  ComplaintStatus,
  ComplaintSummaryDto,
  ComplaintUrgency,
  LoginResponse,
  PageResponse,
  SummaryPeriod,
  UserSummary,
} from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '');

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
