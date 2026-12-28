import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import App from './App';
import type { VisitorEventEnvelope } from './types';

let lastWsOptions: {
  token: string;
  destinations: string[];
  onEvent: (event: VisitorEventEnvelope) => void;
  onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting') => void;
} | null = null;

let lastSubscriptions: Array<{ destination: string; onMessage: (body: string) => void }> = [];

vi.mock('./ws', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./ws')>().catch(() => ({}));
  return {
    ...actual,
    connectStompDestinations: (opts: {
      token: string;
      subscriptions: Array<{ destination: string; onMessage: (body: string) => void }>;
      onStatusChange?: (status: 'connecting' | 'connected' | 'reconnecting') => void;
    }) => {
      lastSubscriptions = opts.subscriptions;
      lastWsOptions = {
        token: opts.token,
        destinations: opts.subscriptions.map((s) => s.destination),
        onStatusChange: opts.onStatusChange,
        onEvent: (event: VisitorEventEnvelope) => {
          for (const sub of opts.subscriptions) {
            if (sub.destination.endsWith('/visitors')) {
              sub.onMessage(JSON.stringify(event));
            }
          }
        },
      };
      opts.onStatusChange?.('connected');
      return () => {};
    },
    connectVisitorStream: (opts: NonNullable<typeof lastWsOptions>) => {
      lastWsOptions = opts;
      opts.onStatusChange?.('connected');
      return () => {};
    },
  };
});

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

const residentUser = {
  id: 2,
  communityId: 1,
  email: 'resident.a101@example.test',
  fullName: 'Demo Resident A',
  role: 'RESIDENT' as const,
  flatIds: [1],
  flatLabels: ['A-101'],
};

const adminUser = {
  id: 1,
  communityId: 1,
  email: 'admin@example.test',
  fullName: 'Demo Admin',
  role: 'ADMIN' as const,
  flatIds: [],
  flatLabels: [],
};

function summaryPayload(period: 'TODAY' | 'WEEK' | 'MONTH', totalCount: number, openIssues: unknown[] = []) {
  return {
    period,
    timezone: 'UTC',
    periodStart: '2026-12-27T00:00:00Z',
    generatedAt: '2026-12-27T10:00:00Z',
    totalCount,
    byCategory: {
      PLUMBING: totalCount,
      ELECTRICAL: 0,
      LIFT_ELEVATOR: 0,
      HOUSEKEEPING: 0,
      PARKING_SECURITY: 0,
      AMENITIES: 0,
      BILLING_ADMIN: 0,
    },
    byStatus: {
      OPEN: totalCount,
      IN_PROGRESS: 0,
      RESOLVED: 0,
      CLOSED: 0,
    },
    byUrgency: {
      LOW: 0,
      MEDIUM: totalCount,
      HIGH: 0,
    },
    openCount: openIssues.length,
    openIssues,
  };
}

describe('CommunityHub complaints slice', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
    lastWsOptions = null;
    lastSubscriptions = [];
  });

  it('validates login fields client-side and shows server error on invalid credentials', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() =>
      jsonResponse(
        {
          timestamp: '2026-12-25T00:00:00Z',
          status: 401,
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
          path: '/api/v1/auth/login',
          correlationId: 'abc',
          fieldErrors: [],
        },
        401
      )
    );

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter both email and password.');
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'a@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('verifies cached session via fetchMe on load and clears it on 401', async () => {
    sessionStorage.setItem(
      'communityhub_session',
      JSON.stringify({
        accessToken: 'expired-jwt',
        tokenType: 'Bearer',
        expiresInSeconds: 3600,
        user: residentUser,
      })
    );

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() =>
      jsonResponse({ status: 401, error: 'UNAUTHORIZED', message: 'Expired' }, 401)
    );

    render(<App />);
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(sessionStorage.getItem('communityhub_session')).toBeNull();
  });

  it('recovers gracefully from corrupted sessionStorage', () => {
    sessionStorage.setItem('communityhub_session', '{not-json');
    render(<App />);
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(sessionStorage.getItem('communityhub_session')).toBeNull();
  });

  it('shows Access limited view for STAFF/COMMITTEE and lets them sign out', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() =>
      jsonResponse({
        accessToken: 'jwt-staff',
        tokenType: 'Bearer',
        expiresInSeconds: 3600,
        user: { ...residentUser, role: 'STAFF', flatIds: [], flatLabels: [] },
      })
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'staff@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/Access limited/i)).toBeInTheDocument();
    expect(screen.getByText('STAFF')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('lets a guard register a visitor, updates live on approval, and alerts to call resident on expiry', async () => {
    const guardUser = {
      id: 4,
      communityId: 1,
      email: 'guard@example.test',
      fullName: 'Demo Guard',
      role: 'GUARD' as const,
      flatIds: [],
      flatLabels: [],
    };
    const pendingVisitor = {
      id: 101,
      communityId: 1,
      flatId: 1,
      flatLabel: 'A-101',
      visitorName: 'Ravi Kumar',
      purpose: 'Delivery',
      status: 'PENDING' as const,
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      decidedAt: null,
      expiredAt: null,
      actionHint: null,
      version: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const expiredVisitor = {
      ...pendingVisitor,
      id: 102,
      visitorName: 'Priya Guest',
      purpose: 'Guest',
      flatId: 2,
      flatLabel: 'B-202',
      status: 'EXPIRED_NO_REPLY' as const,
      expiredAt: new Date().toISOString(),
      actionHint: 'No reply received. Call the resident to confirm entry.',
      version: 1,
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'jwt-guard',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: guardUser,
        });
      }
      if (url.endsWith('/api/v1/flats')) {
        return jsonResponse([
          { id: 1, towerCode: 'A', flatNumber: '101', label: 'A-101' },
          { id: 2, towerCode: 'B', flatNumber: '202', label: 'B-202' },
        ]);
      }
      if (init?.method === 'POST' && url.endsWith('/api/v1/visitors')) {
        const headers = new Headers(init.headers);
        expect(headers.get('Idempotency-Key')).toBeTruthy();
        const body = JSON.parse(String(init.body));
        expect(body).toEqual({ flatId: 1, visitorName: 'Ravi Kumar', purpose: 'Delivery' });
        return jsonResponse(pendingVisitor, 201);
      }
      return jsonResponse({
        content: [expiredVisitor],
        page: 0,
        size: 20,
        totalElements: 1,
        totalPages: 1,
      });
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'guard@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('heading', { name: /register visitor/i })).toBeInTheDocument();
    expect(await screen.findByText(/call the resident/i)).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'A-101' })).toBeInTheDocument();
    expect(lastWsOptions?.destinations).toEqual([
      '/topic/gates/1/visitors',
      '/topic/users/4/notifications',
    ]);

    fireEvent.change(screen.getByLabelText(/visitor name/i), { target: { value: 'Ravi Kumar' } });
    fireEvent.change(screen.getByLabelText(/purpose/i), { target: { value: 'Delivery' } });
    fireEvent.change(screen.getByLabelText(/^flat$/i), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /register visitor/i }));

    expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
    expect(screen.getByText('Waiting')).toBeInTheDocument();

    // Live WebSocket approval updates GuardView immediately
    act(() => {
      lastWsOptions?.onEvent({
        eventId: 'evt-1',
        eventType: 'visitor.approved',
        version: 1,
        occurredAt: new Date().toISOString(),
        payload: {
          ...pendingVisitor,
          status: 'APPROVED',
          decidedAt: new Date().toISOString(),
          version: 1,
        },
      });
    });

    expect(await screen.findByText('Approved')).toBeInTheDocument();
  });

  it('shows live visitor banner for resident, supports Approve, and handles 409 conflict', async () => {
    const pendingVisitor = {
      id: 201,
      communityId: 1,
      flatId: 1,
      flatLabel: 'A-101',
      visitorName: 'Asha Courier',
      purpose: 'Delivery',
      status: 'PENDING' as const,
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      decidedAt: null,
      expiredAt: null,
      actionHint: null,
      version: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    let patchCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'jwt-res',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: residentUser,
        });
      }
      if (url.includes('/api/v1/complaints')) {
        return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
      }
      if (init?.method === 'PATCH' && url.endsWith('/api/v1/visitors/201/decision')) {
        patchCalls++;
        if (patchCalls === 1) {
          return jsonResponse(
            {
              timestamp: new Date().toISOString(),
              status: 409,
              error: 'VISITOR_ALREADY_DECIDED',
              message: 'This visitor request has already been decided.',
              path: '/api/v1/visitors/201/decision',
              correlationId: 'c-1',
            },
            409
          );
        }
        return jsonResponse({ ...pendingVisitor, status: 'APPROVED', version: 1 });
      }
      if (url.includes('/api/v1/visitors')) {
        return jsonResponse({
          content: patchCalls > 0 ? [{ ...pendingVisitor, status: 'APPROVED', version: 1 }] : [pendingVisitor],
          page: 0,
          size: 20,
          totalElements: 1,
          totalPages: 1,
        });
      }
      return jsonResponse({});
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'resident.a101@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    // Pending visitor banner appears even while Complaints tab is default
    expect(await screen.findByText(/Asha Courier/)).toBeInTheDocument();
    expect(lastWsOptions?.destinations).toEqual([
      '/topic/flats/1/visitors',
      '/topic/users/2/notifications',
    ]);

    fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already been decided/i);
  });

  it('lets a multi-flat resident choose flat, category, and urgency and sends Idempotency-Key', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'jwt-res',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: { ...residentUser, flatIds: [1, 3], flatLabels: ['A-101', 'C-303'] },
        });
      }
      if (url.includes('/api/v1/visitors')) {
        return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
      }
      if (init?.method === 'POST' && url.endsWith('/api/v1/complaints')) {
        const headers = new Headers(init?.headers);
        expect(headers.get('Idempotency-Key')).toBeTruthy();
        const body = JSON.parse(String(init?.body));
        expect(body.flatId).toBe(3);
        expect(body.category).toBe('PLUMBING');
        expect(body.urgency).toBe('HIGH');
        return jsonResponse(
          {
            id: 10,
            communityId: 1,
            flatId: 3,
            flatLabel: 'C-303',
            createdByUserId: 2,
            createdByName: 'Demo Resident A',
            title: 'Sink leak',
            description: 'Dripping tap',
            locationZone: 'Kitchen',
            category: 'PLUMBING',
            urgency: 'HIGH',
            status: 'OPEN',
            resolutionNotes: null,
            version: 0,
            createdAt: '2026-12-25T00:00:00Z',
            updatedAt: '2026-12-25T00:00:00Z',
          },
          201
        );
      }
      return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'resident.a101@example.test' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    const flatSelect = await screen.findByLabelText(/^flat$/i);
    fireEvent.change(flatSelect, { target: { value: '3' } });

    const catSelect = screen.getByLabelText(/^category$/i);
    expect(catSelect).not.toContainHTML('UNCATEGORISED');
    fireEvent.change(catSelect, { target: { value: 'PLUMBING' } });
    fireEvent.change(screen.getByLabelText(/^urgency$/i), { target: { value: 'HIGH' } });

    fireEvent.change(screen.getByLabelText(/^title$/i), { target: { value: 'Sink leak' } });
    fireEvent.change(screen.getByLabelText(/^location$/i), { target: { value: 'Kitchen' } });
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: 'Dripping tap' } });
    fireEvent.click(screen.getByRole('button', { name: /submit complaint/i }));

    expect(await screen.findByText('Sink leak')).toBeInTheDocument();
    expect(screen.getByText(/Flat C-303/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Plumbing, High urgency');
  });

  it('separates resident load error from submit validation error', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'jwt-res',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: residentUser,
        });
      }
      if (url.includes('/api/v1/visitors')) {
        return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
      }
      return jsonResponse({ status: 500, error: 'INTERNAL_ERROR', message: 'List unavailable' }, 500);
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'resident.a101@example.test' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('List unavailable')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /submit complaint/i }));
    expect(screen.getByText('Title, location, and category are required.')).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });

  it('lets an admin switch summary periods, change urgency, keep drafts across filters, and paginate', async () => {
    const existing = {
      id: 20,
      communityId: 1,
      flatId: 2,
      flatLabel: 'B-202',
      createdByUserId: 3,
      createdByName: 'Demo Resident B',
      title: 'Hallway light out',
      description: 'Dark corridor',
      locationZone: 'Floor 2',
      category: 'UNCATEGORISED' as const,
      urgency: 'LOW' as const,
      status: 'OPEN' as const,
      resolutionNotes: null,
      version: 2,
      createdAt: '2026-12-25T00:00:00Z',
      updatedAt: '2026-12-25T00:00:00Z',
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'jwt-adm',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: adminUser,
        });
      }
      if (url.includes('/api/v1/complaints/summary?period=TODAY')) {
        return jsonResponse(summaryPayload('TODAY', 1, [existing]));
      }
      if (url.includes('/api/v1/complaints/summary?period=WEEK')) {
        return jsonResponse(summaryPayload('WEEK', 3, [existing]));
      }
      if (url.includes('/api/v1/complaints/summary?period=MONTH')) {
        return jsonResponse(summaryPayload('MONTH', 7, [existing]));
      }
      if (init?.method === 'PATCH' && url.endsWith('/api/v1/complaints/20')) {
        const body = JSON.parse(String(init.body));
        expect(body.version).toBe(2);
        expect(body.category).toBe('ELECTRICAL');
        expect(body.urgency).toBe('HIGH');
        expect(body.status).toBe('IN_PROGRESS');
        expect(body.resolutionNotes).toBe('Electrician scheduled');
        return jsonResponse({
          ...existing,
          category: 'ELECTRICAL',
          urgency: 'HIGH',
          status: 'IN_PROGRESS',
          resolutionNotes: 'Electrician scheduled',
          version: 3,
        });
      }
      if (url.includes('page=1')) {
        return jsonResponse({ content: [], page: 1, size: 20, totalElements: 21, totalPages: 2 });
      }
      return jsonResponse({ content: [existing], page: 0, size: 20, totalElements: 21, totalPages: 2 });
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/1 raised · 1 currently open/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hallway light out' })).toBeInTheDocument();

    // Switch summary period: This week -> This month
    fireEvent.click(screen.getByRole('button', { name: 'This week' }));
    expect(await screen.findByText(/3 raised · 1 currently open/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'This month' }));
    expect(await screen.findByText(/7 raised · 1 currently open/i)).toBeInTheDocument();

    const notesInput = screen.getByLabelText(/resolution notes/i);
    expect(notesInput).toHaveAttribute('maxLength', '2000');

    // Edit draft (category, urgency, status, notes)
    fireEvent.change(screen.getByLabelText(/^category$/i), { target: { value: 'ELECTRICAL' } });
    fireEvent.change(screen.getByLabelText(/^urgency$/i), { target: { value: 'HIGH' } });
    fireEvent.change(screen.getByLabelText(/^status$/i), { target: { value: 'IN_PROGRESS' } });
    fireEvent.change(notesInput, { target: { value: 'Electrician scheduled' } });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();

    // Change filter — unsaved draft stays intact
    fireEvent.change(screen.getByLabelText(/filter by status/i), { target: { value: 'OPEN' } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('status=OPEN'), expect.anything())
    );
    expect(screen.getByLabelText(/^category$/i)).toHaveValue('ELECTRICAL');
    expect(screen.getByLabelText(/^urgency$/i)).toHaveValue('HIGH');
    expect(screen.getByLabelText(/resolution notes/i)).toHaveValue('Electrician scheduled');

    // Paginate forward and back
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByText(/no complaints match/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /previous/i }));
    expect(await screen.findByRole('heading', { name: 'Hallway light out' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^urgency$/i)).toHaveValue('HIGH');

    // Save sends version=2 + urgency=HIGH and clears unsaved badge
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Updated complaint #20.');
    });
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  });

  it('omits empty resolutionNotes on PATCH so existing notes are preserved', async () => {
    const existing = {
      id: 21,
      communityId: 1,
      flatId: 2,
      flatLabel: 'B-202',
      createdByUserId: 3,
      createdByName: 'Demo Resident B',
      title: 'Lift button stuck',
      description: null,
      locationZone: 'Lobby',
      category: 'LIFT_ELEVATOR' as const,
      urgency: 'MEDIUM' as const,
      status: 'IN_PROGRESS' as const,
      resolutionNotes: 'Existing note',
      version: 1,
      createdAt: '2026-12-25T00:00:00Z',
      updatedAt: '2026-12-25T00:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'jwt-adm',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: adminUser,
        });
      }
      if (url.includes('/api/v1/complaints/summary')) {
        return jsonResponse(summaryPayload('TODAY', 1, [existing]));
      }
      if (init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        expect(body).not.toHaveProperty('resolutionNotes');
        expect(body.version).toBe(1);
        expect(body.urgency).toBe('MEDIUM');
        return jsonResponse({ ...existing, status: 'RESOLVED', version: 2 });
      }
      return jsonResponse({ content: [existing], page: 0, size: 20, totalElements: 1, totalPages: 1 });
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('heading', { name: 'Lift button stuck' })).toBeInTheDocument();
    // UNCATEGORISED must not be selectable once categorised
    const catSelect = screen.getByLabelText(/^category$/i);
    expect(catSelect).not.toContainHTML('UNCATEGORISED');

    fireEvent.change(screen.getByLabelText(/resolution notes/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/^status$/i), { target: { value: 'RESOLVED' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Updated complaint #21.');
    });
  });

  it('shows notification unread count, updates live over WS, marks read and marks all read', async () => {
    let unread = 2;
    const notifications = [
      {
        id: 10,
        type: 'COMPLAINT_CREATED' as const,
        title: 'New complaint: Tap leaking',
        message: 'Flat A-101 (HIGH, PLUMBING)',
        referenceType: 'COMPLAINT' as const,
        referenceId: 50,
        read: false,
        readAt: null as string | null,
        createdAt: new Date().toISOString(),
      },
      {
        id: 11,
        type: 'COMPLAINT_OVERDUE_REMINDER' as const,
        title: 'Reminder: Complaint open over 24 hours',
        message: 'Lobby light - Flat B-202 (LOW, ELECTRICAL)',
        referenceType: 'COMPLAINT' as const,
        referenceId: 51,
        read: false,
        readAt: null as string | null,
        createdAt: new Date().toISOString(),
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        return jsonResponse({
          accessToken: 'jwt-adm',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: adminUser,
        });
      }
      if (url.endsWith('/api/v1/notifications/unread-count')) {
        return jsonResponse({ unreadCount: unread });
      }
      if (url.includes('/api/v1/notifications?')) {
        return jsonResponse({
          content: notifications,
          page: 0,
          size: 20,
          totalElements: notifications.length,
          totalPages: 1,
        });
      }
      if (init?.method === 'PATCH' && url.endsWith('/api/v1/notifications/10/read')) {
        unread = 1;
        notifications[0] = { ...notifications[0], read: true, readAt: new Date().toISOString() };
        return jsonResponse(notifications[0]);
      }
      if (init?.method === 'POST' && url.endsWith('/api/v1/notifications/read-all')) {
        unread = 0;
        notifications[1] = { ...notifications[1], read: true, readAt: new Date().toISOString() };
        return jsonResponse({ markedReadCount: 1, unreadCount: 0 });
      }
      if (url.includes('/api/v1/complaints/summary')) {
        return jsonResponse(summaryPayload('TODAY', 0, []));
      }
      return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    const bell = await screen.findByRole('button', { name: /notifications, 2 unread/i });
    fireEvent.click(bell);

    expect(await screen.findByText('New complaint: Tap leaking')).toBeInTheDocument();
    expect(screen.getByText('Reminder: Complaint open over 24 hours')).toBeInTheDocument();

    // Mark first item read
    const markButtons = screen.getAllByRole('button', { name: /^mark read$/i });
    fireEvent.click(markButtons[0]);
    expect(await screen.findByRole('button', { name: /notifications, 1 unread/i })).toBeInTheDocument();

    // Mark all remaining read
    fireEvent.click(screen.getByRole('button', { name: /mark all read/i }));
    expect(await screen.findByRole('button', { name: /^notifications$/i })).toBeInTheDocument();

    // Live WS notification pushes unread count up immediately
    act(() => {
      const nSub = lastSubscriptions.find((s) => s.destination === '/topic/users/1/notifications');
      expect(nSub).toBeDefined();
      nSub?.onMessage(
        JSON.stringify({
          eventId: 'ntf-live-1',
          eventType: 'notification.created',
          version: 1,
          occurredAt: new Date().toISOString(),
          unreadCount: 1,
          notification: {
            id: 12,
            type: 'COMPLAINT_CREATED',
            title: 'Live complaint alert',
            message: 'Flat A-101 (HIGH, PLUMBING)',
            referenceType: 'COMPLAINT',
            referenceId: 52,
            read: false,
            readAt: null,
            createdAt: new Date().toISOString(),
          },
        })
      );
    });
    expect(await screen.findByRole('button', { name: /notifications, 1 unread/i })).toBeInTheDocument();
    expect(screen.getByText('Live complaint alert')).toBeInTheDocument();
  });

  it('lets admin post announcements and shows read-only XSS-safe feed to resident and guard', async () => {
    const xssBody = '<script>alert(1)</script> Water off from 9 AM.';
    const announcements = [
      {
        id: 1,
        communityId: 1,
        title: 'Water tank cleaning',
        body: xssBody,
        category: 'EMERGENCY' as const,
        postedByName: 'Demo Admin',
        createdAt: new Date().toISOString(),
      },
    ];

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/login')) {
        const body = JSON.parse(String(init?.body));
        const user =
          body.email === 'admin@example.test'
            ? adminUser
            : body.email === 'guard@example.test'
              ? { ...residentUser, id: 4, role: 'GUARD' as const, flatIds: [], flatLabels: [] }
              : residentUser;
        return jsonResponse({
          accessToken: `jwt-${user.role}`,
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user,
        });
      }
      if (url.endsWith('/api/v1/notifications/unread-count')) {
        return jsonResponse({ unreadCount: 0 });
      }
      if (url.includes('/api/v1/complaints/summary')) {
        return jsonResponse(summaryPayload('TODAY', 0, []));
      }
      if (url.endsWith('/api/v1/flats')) {
        return jsonResponse([{ id: 1, towerCode: 'A', flatNumber: '101', label: 'A-101' }]);
      }
      if (init?.method === 'POST' && url.endsWith('/api/v1/announcements')) {
        const headers = new Headers(init.headers);
        expect(headers.get('Idempotency-Key')).toBeTruthy();
        const body = JSON.parse(String(init.body));
        const created = {
          id: 2,
          communityId: 1,
          title: body.title,
          body: body.body,
          category: body.category,
          postedByName: 'Demo Admin',
          createdAt: new Date().toISOString(),
        };
        announcements.push(created);
        return jsonResponse(created, 201);
      }
      if (url.includes('/api/v1/announcements')) {
        return jsonResponse({
          content: announcements,
          page: 0,
          size: 20,
          totalElements: announcements.length,
          totalPages: 1,
        });
      }
      return jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 });
    });

    // Admin posts announcement
    const { unmount } = render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    fireEvent.click(await screen.findByRole('button', { name: /announcements/i }));
    expect(await screen.findByRole('heading', { name: /post announcement/i })).toBeInTheDocument();
    expect(await screen.findByText(xssBody)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^title$/i), { target: { value: 'Society meeting' } });
    fireEvent.change(screen.getByLabelText(/^category$/i), { target: { value: 'MEETING' } });
    fireEvent.change(screen.getByLabelText(/^message$/i), { target: { value: 'Sunday at 6 PM.' } });
    fireEvent.click(screen.getByRole('button', { name: /post announcement/i }));

    expect(await screen.findByRole('status')).toHaveTextContent('Announcement posted: Society meeting');
    expect(await screen.findByText('Society meeting')).toBeInTheDocument();
    unmount();
    sessionStorage.clear();

    // Resident reads announcements without post form
    const resRender = render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'resident.a101@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    fireEvent.click(await screen.findByRole('button', { name: /announcements/i }));
    expect(await screen.findByText('Water tank cleaning')).toBeInTheDocument();
    expect(screen.getByText(xssBody)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /post announcement/i })).not.toBeInTheDocument();
    resRender.unmount();
    sessionStorage.clear();

    // Guard reads announcements without post form
    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'guard@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    fireEvent.click(await screen.findByRole('button', { name: /announcements/i }));
    expect(await screen.findByText('Society meeting')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /post announcement/i })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalled();
  });
});
