import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  DEFAULT_PAGE_SIZE,
  createComplaint,
  decideVisitor,
  generateIdempotencyKey,
  listComplaints,
  listVisitors,
} from '../api';
import {
  COMPLAINT_URGENCIES,
  RESIDENT_COMPLAINT_CATEGORIES,
  urgencyBadgeClass,
  type ComplaintCategory,
  type ComplaintDto,
  type ComplaintUrgency,
  type NotificationEventEnvelope,
  type UserSummary,
  type VisitorDecision,
  type VisitorDto,
  type VisitorEventEnvelope,
} from '../types';
import { connectStompDestinations, type WsConnectionStatus } from '../ws';
import { AnnouncementsPanel } from './AnnouncementsPanel';
import { NotificationBell } from './NotificationBell';
import { VisitorRequestCard } from './VisitorRequestsPanel';

interface ResidentViewProps {
  token: string;
  user: UserSummary;
  onLogout: () => void;
}

type ResidentTab = 'complaints' | 'visitors' | 'announcements';

function mergeVisitor(list: VisitorDto[], incoming: VisitorDto): VisitorDto[] {
  const idx = list.findIndex((item) => item.id === incoming.id);
  if (idx >= 0) {
    if (incoming.version < list[idx].version) {
      return list;
    }
    const copy = [...list];
    copy[idx] = incoming;
    return copy;
  }
  return [incoming, ...list].slice(0, DEFAULT_PAGE_SIZE);
}

export function ResidentView({ token, user, onLogout }: ResidentViewProps) {
  const [activeTab, setActiveTab] = useState<ResidentTab>('complaints');

  const [complaints, setComplaints] = useState<ComplaintDto[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [visitors, setVisitors] = useState<VisitorDto[]>([]);
  const [visitorPage, setVisitorPage] = useState(0);
  const [visitorTotalPages, setVisitorTotalPages] = useState(0);
  const [visitorTotalElements, setVisitorTotalElements] = useState(0);
  const [visitorsLoading, setVisitorsLoading] = useState(true);
  const [visitorsError, setVisitorsError] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<number | null>(null);
  const [visitorNotice, setVisitorNotice] = useState<string | null>(null);
  const [visitorActionError, setVisitorActionError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [incomingNotification, setIncomingNotification] = useState<NotificationEventEnvelope | null>(null);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [selectedFlatId, setSelectedFlatId] = useState<number | undefined>(user.flatIds[0]);
  const [title, setTitle] = useState('');
  const [locationZone, setLocationZone] = useState('');
  const [category, setCategory] = useState<ComplaintCategory | ''>('');
  const [urgency, setUrgency] = useState<ComplaintUrgency>('MEDIUM');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const requestSeqRef = useRef(0);
  const visitorSeqRef = useRef(0);
  const visitorPageRef = useRef(visitorPage);
  visitorPageRef.current = visitorPage;

  const flatIdsKey = user.flatIds.join(',');

  useEffect(() => {
    setSelectedFlatId((prev) =>
      prev !== undefined && user.flatIds.includes(prev) ? prev : user.flatIds[0]
    );
  }, [user.flatIds]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function loadVisitors(targetPage: number, signal?: AbortSignal) {
    const seq = ++visitorSeqRef.current;
    setVisitorsLoading(true);
    setVisitorsError(null);
    try {
      const result = await listVisitors(
        token,
        { page: targetPage, size: DEFAULT_PAGE_SIZE },
        signal
      );
      if (signal?.aborted || seq !== visitorSeqRef.current) return;
      setVisitors(result.content);
      setVisitorPage(result.page);
      setVisitorTotalPages(result.totalPages);
      setVisitorTotalElements(result.totalElements);
    } catch (err) {
      if (signal?.aborted || seq !== visitorSeqRef.current) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setVisitorsError(
        err instanceof ApiError ? err.message : 'Could not load visitor requests.'
      );
    } finally {
      if (!signal?.aborted && seq === visitorSeqRef.current) {
        setVisitorsLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadVisitors(visitorPage, controller.signal);
    return () => controller.abort();
  }, [token, visitorPage]);

  useEffect(() => {
    const handleFocus = () => {
      void loadVisitors(visitorPageRef.current);
    };
    window.addEventListener('focus', handleFocus);

    const visitorSubscriptions = user.flatIds.map((id) => ({
      destination: `/topic/flats/${id}/visitors`,
      onMessage: (body: string) => {
        try {
          const event = JSON.parse(body) as VisitorEventEnvelope;
          if (!event || !event.payload || typeof event.payload.id !== 'number') {
            return;
          }
          const incoming = event.payload;
          if (visitorPageRef.current === 0) {
            setVisitors((prev) => {
              const existed = prev.some((v) => v.id === incoming.id);
              if (!existed) {
                setVisitorTotalElements((count) => count + 1);
              }
              return mergeVisitor(prev, incoming);
            });
          } else {
            setVisitors((prev) =>
              prev.some((v) => v.id === incoming.id) ? mergeVisitor(prev, incoming) : prev
            );
          }
          if (event.eventType === 'visitor.requested') {
            setVisitorNotice(`Visitor waiting at gate: ${incoming.visitorName} (${incoming.flatLabel}).`);
          }
        } catch {
          // ignore malformed frames; REST remains source of truth
        }
      },
    }));

    const notificationSubscription = {
      destination: `/topic/users/${user.id}/notifications`,
      onMessage: (body: string) => {
        try {
          const parsed = JSON.parse(body) as NotificationEventEnvelope;
          if (parsed && parsed.notification && typeof parsed.notification.id === 'number') {
            setIncomingNotification(parsed);
          }
        } catch {
          // ignore malformed frames; REST remains source of truth
        }
      },
    };

    const disconnect = connectStompDestinations({
      token,
      subscriptions: [...visitorSubscriptions, notificationSubscription],
      onStatusChange: setWsStatus,
      onReconnect: () => {
        setReconnectSeq((s) => s + 1);
        void loadVisitors(visitorPageRef.current);
      },
      onAuthError: onLogout,
    });

    return () => {
      window.removeEventListener('focus', handleFocus);
      disconnect();
    };
  }, [token, user.id, flatIdsKey]);

  async function handleVisitorDecision(visitorId: number, decision: VisitorDecision) {
    setVisitorActionError(null);
    setVisitorNotice(null);
    setDecidingId(visitorId);
    try {
      const updated = await decideVisitor(token, visitorId, decision);
      setVisitors((prev) => mergeVisitor(prev, updated));
      setVisitorNotice(
        decision === 'APPROVE'
          ? `Approved entry for ${updated.visitorName}.`
          : `Rejected entry for ${updated.visitorName}.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setVisitorActionError(
        err instanceof ApiError ? err.message : 'Could not save visitor decision.'
      );
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
        void loadVisitors(visitorPageRef.current);
      }
    } finally {
      setDecidingId(null);
    }
  }

  async function load(targetPage: number, signal?: AbortSignal) {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await listComplaints(
        token,
        { page: targetPage, size: DEFAULT_PAGE_SIZE },
        signal
      );
      if (signal?.aborted || seq !== requestSeqRef.current) return;
      setComplaints(result.content);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotalElements(result.totalElements);
    } catch (err) {
      if (signal?.aborted || seq !== requestSeqRef.current) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'Could not load complaints.');
    } finally {
      if (!signal?.aborted && seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(page, controller.signal);
    return () => {
      controller.abort();
    };
  }, [token, page]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setNotice(null);

    const trimmedTitle = title.trim();
    const trimmedLocation = locationZone.trim();
    const trimmedDescription = description.trim();

    if (!trimmedTitle || !trimmedLocation || !category) {
      setSubmitError('Title, location, and category are required.');
      return;
    }

    if (description.length > 0 && !trimmedDescription) {
      setSubmitError('Description cannot be only whitespace.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: {
        flatId?: number;
        title: string;
        description?: string;
        locationZone: string;
        category: ComplaintCategory;
        urgency: ComplaintUrgency;
      } = {
        title: trimmedTitle,
        locationZone: trimmedLocation,
        category,
        urgency,
      };
      if (selectedFlatId !== undefined) {
        payload.flatId = selectedFlatId;
      }
      if (trimmedDescription) {
        payload.description = trimmedDescription;
      }

      const created = await createComplaint(token, payload, idempotencyKeyRef.current);
      idempotencyKeyRef.current = generateIdempotencyKey();
      setTitle('');
      setLocationZone('');
      setCategory('');
      setUrgency('MEDIUM');
      setDescription('');
      setNotice(`Complaint submitted (${created.category}, ${created.urgency} urgency).`);
      if (page === 0) {
        setComplaints((prev) =>
          prev.some((c) => c.id === created.id)
            ? prev
            : [created, ...prev].slice(0, DEFAULT_PAGE_SIZE)
        );
        setTotalElements((prev) => prev + 1);
      } else {
        setPage(0);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setSubmitError(err instanceof ApiError ? err.message : 'Could not submit complaint.');
    } finally {
      setSubmitting(false);
    }
  }

  const pendingVisitors = visitors.filter((v) => v.status === 'PENDING');
  const wsLabel =
    wsStatus === 'connected' ? 'Live' : wsStatus === 'reconnecting' ? 'Reconnecting' : 'Connecting';
  const wsDotClass =
    wsStatus === 'connected'
      ? 'bg-emerald-500'
      : wsStatus === 'reconnecting'
        ? 'bg-amber-500'
        : 'bg-slate-400';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
              CommunityHub · Resident
            </p>
            <h1 className="truncate text-lg font-bold text-slate-900">
              {user.fullName}
              {user.flatLabels.length > 0 && (
                <span className="ml-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  Flat {user.flatLabels.join(', ')}
                </span>
              )}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {user.flatIds.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                <span className={`h-2 w-2 rounded-full ${wsDotClass}`} aria-hidden="true" />
                {wsLabel}
              </span>
            )}
            <NotificationBell
              token={token}
              onAuthError={onLogout}
              incomingEvent={incomingNotification}
              reconnectSeq={reconnectSeq}
            />
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        {visitorActionError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {visitorActionError}
          </div>
        )}
        {visitorNotice && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
          >
            {visitorNotice}
          </div>
        )}

        {activeTab === 'complaints' && pendingVisitors.length > 0 && (
          <section aria-label="Pending visitor requests" className="space-y-3">
            <h2 className="text-sm font-semibold text-amber-900">
              Visitor waiting at the gate
            </h2>
            {pendingVisitors.map((v) => (
              <VisitorRequestCard
                key={v.id}
                visitor={v}
                nowMs={nowMs}
                busy={decidingId === v.id}
                onDecide={handleVisitorDecision}
                highlighted
              />
            ))}
          </section>
        )}

        <nav aria-label="Resident sections" className="flex gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('complaints')}
            className={`min-h-[44px] border-b-2 px-4 text-sm font-semibold ${
              activeTab === 'complaints'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Complaints
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('visitors')}
            className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-semibold ${
              activeTab === 'visitors'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Visitors
            {pendingVisitors.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                {pendingVisitors.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('announcements')}
            className={`min-h-[44px] border-b-2 px-4 text-sm font-semibold ${
              activeTab === 'announcements'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Announcements
          </button>
        </nav>

        {activeTab === 'announcements' ? (
          <AnnouncementsPanel token={token} canPost={false} onAuthError={onLogout} />
        ) : activeTab === 'visitors' ? (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Visitor requests</h2>
              {visitorTotalElements > 0 && (
                <p className="text-xs text-slate-500">{visitorTotalElements} total</p>
              )}
            </div>

            {visitorsError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {visitorsError}
              </div>
            )}

            {visitorsLoading ? (
              <p className="text-sm text-slate-500">Loading visitor requests...</p>
            ) : visitors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                No visitor requests for your flat yet.
              </div>
            ) : (
              <ul className="space-y-3">
                {visitors.map((v) => (
                  <li key={v.id}>
                    <VisitorRequestCard
                      visitor={v}
                      nowMs={nowMs}
                      busy={decidingId === v.id}
                      onDecide={handleVisitorDecision}
                    />
                  </li>
                ))}
              </ul>
            )}

            {!visitorsLoading && visitorTotalPages > 1 && (
              <nav
                aria-label="Visitor requests pagination"
                className="flex items-center justify-between gap-2 pt-2"
              >
                <button
                  type="button"
                  disabled={visitorPage <= 0}
                  onClick={() => setVisitorPage((p) => Math.max(0, p - 1))}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-xs text-slate-600">
                  Page {visitorPage + 1} of {visitorTotalPages}
                </span>
                <button
                  type="button"
                  disabled={visitorPage + 1 >= visitorTotalPages}
                  onClick={() => setVisitorPage((p) => p + 1)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Next
                </button>
              </nav>
            )}
          </section>
        ) : (
          <>
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Submit a complaint</h2>
          <p className="mt-1 text-xs text-slate-500">
            Choose the category and urgency that best describe this issue. An admin can adjust them later.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            {user.flatIds.length > 1 && (
              <div>
                <label htmlFor="cmp-flat" className="block text-sm font-medium text-slate-700">
                  Flat
                </label>
                <select
                  id="cmp-flat"
                  value={selectedFlatId ?? ''}
                  onChange={(e) => setSelectedFlatId(Number(e.target.value))}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                >
                  {user.flatIds.map((id, idx) => (
                    <option key={id} value={id}>
                      {user.flatLabels[idx] ?? `Flat #${id}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="cmp-title" className="block text-sm font-medium text-slate-700">
                Title
              </label>
              <input
                id="cmp-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Water dripping under sink"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cmp-category" className="block text-sm font-medium text-slate-700">
                  Category
                </label>
                <select
                  id="cmp-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ComplaintCategory | '')}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                  required
                >
                  <option value="">Select a category</option>
                  {RESIDENT_COMPLAINT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cmp-urgency" className="block text-sm font-medium text-slate-700">
                  Urgency
                </label>
                <select
                  id="cmp-urgency"
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as ComplaintUrgency)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                  required
                >
                  {COMPLAINT_URGENCIES.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cmp-location" className="block text-sm font-medium text-slate-700">
                Location
              </label>
              <input
                id="cmp-location"
                type="text"
                maxLength={60}
                value={locationZone}
                onChange={(e) => setLocationZone(e.target.value)}
                placeholder="e.g. Kitchen, Bathroom, Lobby"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                required
              />
            </div>

            <div>
              <label htmlFor="cmp-description" className="block text-sm font-medium text-slate-700">
                Description (optional)
              </label>
              <textarea
                id="cmp-description"
                rows={3}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Share helpful details..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
              />
            </div>

            {submitError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {submitError}
              </div>
            )}
            {notice && (
              <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] w-full rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 sm:w-auto"
            >
              {submitting ? 'Submitting...' : 'Submit complaint'}
            </button>
          </form>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">My flat&apos;s complaints</h2>
            {totalElements > 0 && (
              <p className="text-xs text-slate-500">{totalElements} total</p>
            )}
          </div>

          {loadError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {loadError}
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500">Loading complaints...</p>
          ) : complaints.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              No complaints submitted yet.
            </div>
          ) : (
            <ul className="space-y-3">
              {complaints.map((c) => (
                <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-900">{c.title}</h3>
                      <p className="text-xs text-slate-500">
                        Flat {c.flatLabel} · {c.locationZone}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-800">
                        {c.category}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${urgencyBadgeClass(c.urgency)}`}
                      >
                        {c.urgency}
                      </span>
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                        {c.status}
                      </span>
                    </div>
                  </div>
                  {c.description && <p className="mt-2 text-sm text-slate-700">{c.description}</p>}
                  {c.resolutionNotes && (
                    <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                      <span className="font-semibold">Admin note:</span> {c.resolutionNotes}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {!loading && totalPages > 1 && (
            <nav aria-label="Complaints pagination" className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={page <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-xs text-slate-600">
                Page {page + 1} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Next
              </button>
            </nav>
          )}
        </section>
          </>
        )}
      </main>
    </div>
  );
}
