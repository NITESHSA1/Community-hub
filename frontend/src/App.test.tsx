import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import App from './App';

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

describe('CommunityHub complaints slice', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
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

  it('shows Access limited view for GUARD/STAFF/COMMITTEE and lets them sign out', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(() =>
      jsonResponse({
        accessToken: 'jwt-guard',
        tokenType: 'Bearer',
        expiresInSeconds: 3600,
        user: { ...residentUser, role: 'GUARD', flatIds: [], flatLabels: [] },
      })
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'guard@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/Access limited/i)).toBeInTheDocument();
    expect(screen.getByText('GUARD')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
  });

  it('lets a multi-flat resident choose a flat and sends Idempotency-Key', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockImplementationOnce(() =>
        jsonResponse({
          accessToken: 'jwt-res',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: { ...residentUser, flatIds: [1, 3], flatLabels: ['A-101', 'C-303'] },
        })
      )
      .mockImplementationOnce(() =>
        jsonResponse({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 })
      )
      .mockImplementationOnce((_url, init) => {
        const headers = new Headers(init?.headers);
        expect(headers.get('Idempotency-Key')).toBeTruthy();
        const body = JSON.parse(String(init?.body));
        expect(body.flatId).toBe(3);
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
            category: 'UNCATEGORISED',
            status: 'OPEN',
            resolutionNotes: null,
            version: 0,
            createdAt: '2026-12-25T00:00:00Z',
            updatedAt: '2026-12-25T00:00:00Z',
          },
          201
        );
      });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'resident.a101@example.test' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    const flatSelect = await screen.findByLabelText(/^flat$/i);
    fireEvent.change(flatSelect, { target: { value: '3' } });

    fireEvent.change(screen.getByLabelText(/^title$/i), { target: { value: 'Sink leak' } });
    fireEvent.change(screen.getByLabelText(/^location$/i), { target: { value: 'Kitchen' } });
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: 'Dripping tap' } });
    fireEvent.click(screen.getByRole('button', { name: /submit complaint/i }));

    expect(await screen.findByText('Sink leak')).toBeInTheDocument();
    expect(screen.getByText(/Flat C-303/i)).toBeInTheDocument();
  });

  it('separates resident load error from submit validation error', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() =>
        jsonResponse({
          accessToken: 'jwt-res',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: residentUser,
        })
      )
      .mockImplementationOnce(() =>
        jsonResponse({ status: 500, error: 'INTERNAL_ERROR', message: 'List unavailable' }, 500)
      );

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'resident.a101@example.test' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('List unavailable')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /submit complaint/i }));
    expect(screen.getByText('Title and location are required.')).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
  });

  it('lets an admin send version, keep unsaved drafts across filters, paginate, and enforce notes limit', async () => {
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
      status: 'OPEN' as const,
      resolutionNotes: null,
      version: 2,
      createdAt: '2026-12-25T00:00:00Z',
      updatedAt: '2026-12-25T00:00:00Z',
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock
      .mockImplementationOnce(() =>
        jsonResponse({
          accessToken: 'jwt-adm',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: adminUser,
        })
      )
      .mockImplementationOnce(() =>
        jsonResponse({ content: [existing], page: 0, size: 20, totalElements: 21, totalPages: 2 })
      )
      // Filter change triggers reload returning same item — draft must stay!
      .mockImplementationOnce(() =>
        jsonResponse({ content: [existing], page: 0, size: 20, totalElements: 21, totalPages: 2 })
      )
      // Next page
      .mockImplementationOnce(() =>
        jsonResponse({ content: [], page: 1, size: 20, totalElements: 21, totalPages: 2 })
      )
      // Back to page 0
      .mockImplementationOnce(() =>
        jsonResponse({ content: [existing], page: 0, size: 20, totalElements: 21, totalPages: 2 })
      )
      // Save patch
      .mockImplementationOnce((_url, init) => {
        const body = JSON.parse(String(init?.body));
        expect(body.version).toBe(2);
        expect(body.category).toBe('ELECTRICAL');
        expect(body.status).toBe('IN_PROGRESS');
        expect(body.resolutionNotes).toBe('Electrician scheduled');
        return jsonResponse({
          ...existing,
          category: 'ELECTRICAL',
          status: 'IN_PROGRESS',
          resolutionNotes: 'Electrician scheduled',
          version: 3,
        });
      });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Hallway light out')).toBeInTheDocument();
    const notesInput = screen.getByLabelText(/resolution notes/i);
    expect(notesInput).toHaveAttribute('maxLength', '2000');

    // Edit draft
    fireEvent.change(screen.getByLabelText(/^category$/i), { target: { value: 'ELECTRICAL' } });
    fireEvent.change(screen.getByLabelText(/^status$/i), { target: { value: 'IN_PROGRESS' } });
    fireEvent.change(notesInput, { target: { value: 'Electrician scheduled' } });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();

    // Change filter — unsaved draft stays intact
    fireEvent.change(screen.getByLabelText(/filter by status/i), { target: { value: 'OPEN' } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(screen.getByLabelText(/^category$/i)).toHaveValue('ELECTRICAL');
    expect(screen.getByLabelText(/resolution notes/i)).toHaveValue('Electrician scheduled');

    // Paginate forward and back
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByText(/no complaints match/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /previous/i }));
    expect(await screen.findByText('Hallway light out')).toBeInTheDocument();
    expect(screen.getByLabelText(/^category$/i)).toHaveValue('ELECTRICAL');

    // Save sends version=2 and clears unsaved badge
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
      status: 'IN_PROGRESS' as const,
      resolutionNotes: 'Existing note',
      version: 1,
      createdAt: '2026-12-25T00:00:00Z',
      updatedAt: '2026-12-25T00:00:00Z',
    };

    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() =>
        jsonResponse({
          accessToken: 'jwt-adm',
          tokenType: 'Bearer',
          expiresInSeconds: 3600,
          user: adminUser,
        })
      )
      .mockImplementationOnce(() =>
        jsonResponse({ content: [existing], page: 0, size: 20, totalElements: 1, totalPages: 1 })
      )
      .mockImplementationOnce((_url, init) => {
        const body = JSON.parse(String(init?.body));
        expect(body).not.toHaveProperty('resolutionNotes');
        expect(body.version).toBe(1);
        return jsonResponse({ ...existing, status: 'RESOLVED', version: 2 });
      });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'admin@example.test' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'pass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Lift button stuck')).toBeInTheDocument();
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
});
