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
  formatEnumLabel,
  type ComplaintCategory,
  type ComplaintDto,
  type ComplaintStatus,
  type ComplaintUrgency,
  type NotificationEventEnvelope,
  type UserSummary,
  type VisitorDecision,
  type VisitorDto,
  type VisitorEventEnvelope,
} from '../types';
import { connectStompDestinations, type WsConnectionStatus } from '../ws';
import { AnnouncementsPanel } from './AnnouncementsPanel';
import { NeoWindow } from './NeoWindow';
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

function neoUrgencyClass(urgency: ComplaintUrgency): string {
  switch (urgency) {
    case 'HIGH':
      return 'bg-[#FF6B6B]';
    case 'MEDIUM':
      return 'bg-[#FFE500]';
    case 'LOW':
      return 'bg-[#E9E6DC]';
  }
}

function neoStatusClass(status: ComplaintStatus): string {
  switch (status) {
    case 'OPEN':
      return 'bg-[#FFE500]';
    case 'IN_PROGRESS':
      return 'bg-[#22D3C5]';
    case 'RESOLVED':
      return 'bg-[#B08CFF]';
    case 'CLOSED':
      return 'bg-[#E9E6DC]';
  }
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
      setNotice(
        `Complaint submitted (${formatEnumLabel(created.category)}, ${formatEnumLabel(created.urgency)} urgency).`
      );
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
  const wsClass =
    wsStatus === 'connected'
      ? 'bg-[#22D3C5]'
      : wsStatus === 'reconnecting'
        ? 'bg-[#FFE500]'
        : 'bg-[#E9E6DC]';

  const headingWord =
    activeTab === 'complaints' ? 'home' : activeTab === 'visitors' ? 'gate' : 'notices';

  return (
    <div className="neo-page min-h-screen">
      <header className="border-b-[0.1875rem] border-black bg-white">
        <div className="neo-container flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block border-[0.125rem] border-black bg-[#22D3C5] px-2 py-0.5 text-xs font-black text-black">
                CommunityHub · Resident
              </span>
              {user.flatLabels.length > 0 && (
                <span className="neo-tag bg-[#FFE500]">Flat {user.flatLabels.join(', ')}</span>
              )}
              {user.flatIds.length > 0 && (
                <span className={`neo-tag ${wsClass}`}>{wsLabel}</span>
              )}
            </div>
            <h1 className="mt-1 truncate text-lg font-black tracking-tight text-black">
              {user.fullName}
            </h1>
          </div>

          {/* Single responsive nav: inline in header on sm+, fixed bottom bar on phones */}
          <nav
            aria-label="Resident sections"
            className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 gap-1.5 border-t-[0.1875rem] border-black bg-white p-2 sm:static sm:flex sm:gap-2 sm:border-t-0 sm:bg-transparent sm:p-0"
          >
            <button
              type="button"
              aria-current={activeTab === 'complaints' ? 'page' : undefined}
              onClick={() => setActiveTab('complaints')}
              className={`min-h-[2.75rem] rounded-[0.125rem] border-[0.15625rem] border-black px-2 text-xs font-extrabold text-black focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.5rem] sm:px-3.5 sm:text-sm ${
                activeTab === 'complaints'
                  ? 'bg-[#FFE500] sm:shadow-[0.1875rem_0.1875rem_0_#000]'
                  : 'bg-white hover:bg-[#E9E6DC]'
              }`}
            >
              Complaints
            </button>
            <button
              type="button"
              aria-current={activeTab === 'visitors' ? 'page' : undefined}
              onClick={() => setActiveTab('visitors')}
              className={`inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-[0.125rem] border-[0.15625rem] border-black px-2 text-xs font-extrabold text-black focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.5rem] sm:px-3.5 sm:text-sm ${
                activeTab === 'visitors'
                  ? 'bg-[#FFE500] sm:shadow-[0.1875rem_0.1875rem_0_#000]'
                  : 'bg-white hover:bg-[#E9E6DC]'
              }`}
            >
              Visitors
              {pendingVisitors.length > 0 && (
                <span className="inline-flex min-h-[1.125rem] min-w-[1.125rem] items-center justify-center border-[0.125rem] border-black bg-[#FF6B6B] px-1 text-[0.625rem] font-black leading-none text-black">
                  {pendingVisitors.length}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-current={activeTab === 'announcements' ? 'page' : undefined}
              onClick={() => setActiveTab('announcements')}
              className={`min-h-[2.75rem] rounded-[0.125rem] border-[0.15625rem] border-black px-2 text-xs font-extrabold text-black focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.5rem] sm:px-3.5 sm:text-sm ${
                activeTab === 'announcements'
                  ? 'bg-[#FFE500] sm:shadow-[0.1875rem_0.1875rem_0_#000]'
                  : 'bg-white hover:bg-[#E9E6DC]'
              }`}
            >
              Announcements
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <NotificationBell
              token={token}
              onAuthError={onLogout}
              incomingEvent={incomingNotification}
              reconnectSeq={reconnectSeq}
            />
            <button
              type="button"
              onClick={onLogout}
              className="neo-btn bg-white px-4 text-sm"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="neo-container space-y-5 pb-24 pt-5 sm:pb-10 lg:pt-6">
        {visitorActionError && (
          <div
            role="alert"
            className="border-[0.1875rem] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[0.25rem_0.25rem_0_#000]"
          >
            {visitorActionError}
          </div>
        )}
        {visitorNotice && (
          <div
            role="status"
            className="border-[0.1875rem] border-black bg-[#22D3C5] px-4 py-2.5 text-sm font-black text-black shadow-[0.25rem_0.25rem_0_#000]"
          >
            {visitorNotice}
          </div>
        )}

        {activeTab === 'complaints' && pendingVisitors.length > 0 && (
          <section aria-label="Pending visitor requests" className="space-y-2.5">
            <h2 className="inline-block border-[0.125rem] border-black bg-[#FF6B6B] px-2.5 py-0.5 text-xs font-black text-black">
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

        {/* Large page heading kept on phones only; desktop uses header tabs */}
        <h2 className="neo-display text-3xl text-black sm:hidden">
          Your{' '}
          <mark className="neo-highlight bg-[#FFE500] text-black">{headingWord}</mark>
        </h2>

        {activeTab === 'announcements' ? (
          <AnnouncementsPanel token={token} canPost={false} onAuthError={onLogout} />
        ) : activeTab === 'visitors' ? (
          <>
            {visitorsError && (
              <div
                role="alert"
                className="border-[0.1875rem] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[0.25rem_0.25rem_0_#000]"
              >
                {visitorsError}
              </div>
            )}

            <NeoWindow
              title="Visitor requests"
              accent="turquoise"
              heading
              meta={!visitorsLoading && visitorTotalElements > 0 ? `${visitorTotalElements} total` : undefined}
            >
              {visitorsLoading ? (
                <p className="p-5 text-sm font-bold text-black">Loading visitor requests...</p>
              ) : visitors.length === 0 ? (
                <p className="p-6 text-center text-sm font-bold text-black">
                  No visitor requests for your flat yet.
                </p>
              ) : (
                <ul className="divide-y-[0.1875rem] divide-black">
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
            </NeoWindow>

            {!visitorsLoading && visitorTotalPages > 1 && (
              <nav
                aria-label="Visitor requests pagination"
                className="flex items-center justify-between gap-2 pt-1"
              >
                <button
                  type="button"
                  disabled={visitorPage <= 0}
                  onClick={() => setVisitorPage((p) => Math.max(0, p - 1))}
                  className="neo-btn bg-white px-4 text-sm"
                >
                  Previous
                </button>
                <span className="text-sm font-black text-black">
                  Page {visitorPage + 1} of {visitorTotalPages}
                </span>
                <button
                  type="button"
                  disabled={visitorPage + 1 >= visitorTotalPages}
                  onClick={() => setVisitorPage((p) => p + 1)}
                  className="neo-btn bg-white px-4 text-sm"
                >
                  Next
                </button>
              </nav>
            )}
          </>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(22rem,30%)_minmax(0,1fr)] lg:items-start">
            <NeoWindow title="Submit a complaint" accent="yellow" heading>
              <div className="p-4 sm:p-5">
                <p className="text-sm font-medium text-black/80">
                  Choose the category and urgency that best describe this issue. An admin can adjust
                  them later.
                </p>

                <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
                  {user.flatIds.length > 1 && (
                    <div>
                      <label htmlFor="cmp-flat" className="block text-sm font-extrabold text-black">
                        Flat
                      </label>
                      <select
                        id="cmp-flat"
                        value={selectedFlatId ?? ''}
                        onChange={(e) => setSelectedFlatId(Number(e.target.value))}
                        className="neo-input mt-1 w-full px-3 text-base"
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
                    <label htmlFor="cmp-title" className="block text-sm font-extrabold text-black">
                      Title
                    </label>
                    <input
                      id="cmp-title"
                      type="text"
                      maxLength={120}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Water dripping under sink"
                      className="neo-input mt-1 w-full px-3 text-base"
                      required
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="cmp-category"
                        className="block text-sm font-extrabold text-black"
                      >
                        Category
                      </label>
                      <select
                        id="cmp-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value as ComplaintCategory | '')}
                        className="neo-input mt-1 w-full px-3 text-base"
                        required
                      >
                        <option value="">Select a category</option>
                        {RESIDENT_COMPLAINT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {formatEnumLabel(cat)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="cmp-urgency"
                        className="block text-sm font-extrabold text-black"
                      >
                        Urgency
                      </label>
                      <select
                        id="cmp-urgency"
                        value={urgency}
                        onChange={(e) => setUrgency(e.target.value as ComplaintUrgency)}
                        className="neo-input mt-1 w-full px-3 text-base"
                        required
                      >
                        {COMPLAINT_URGENCIES.map((u) => (
                          <option key={u} value={u}>
                            {formatEnumLabel(u)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="cmp-location" className="block text-sm font-extrabold text-black">
                      Location
                    </label>
                    <input
                      id="cmp-location"
                      type="text"
                      maxLength={60}
                      value={locationZone}
                      onChange={(e) => setLocationZone(e.target.value)}
                      placeholder="e.g. Kitchen, Bathroom, Lobby"
                      className="neo-input mt-1 w-full px-3 text-base"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cmp-description"
                      className="block text-sm font-extrabold text-black"
                    >
                      Description (optional)
                    </label>
                    <textarea
                      id="cmp-description"
                      rows={3}
                      maxLength={2000}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Share helpful details..."
                      className="neo-input mt-1 w-full px-3 py-2 text-base"
                    />
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="border-[0.15625rem] border-black bg-[#FF6B6B] px-3 py-2 text-sm font-bold text-black"
                    >
                      {submitError}
                    </div>
                  )}
                  {notice && (
                    <div
                      role="status"
                      className="border-[0.15625rem] border-black bg-[#22D3C5] px-3 py-2 text-sm font-black text-black"
                    >
                      {notice}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="neo-btn w-full bg-[#FFE500] px-5 text-sm"
                  >
                    {submitting ? 'Submitting...' : 'Submit complaint'}
                  </button>
                </form>
              </div>
            </NeoWindow>

            <div className="min-w-0 space-y-4">
              {loadError && (
                <div
                  role="alert"
                  className="border-[0.1875rem] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[0.25rem_0.25rem_0_#000]"
                >
                  {loadError}
                </div>
              )}

              <NeoWindow
                title="My flat's complaints"
                accent="purple"
                heading
                meta={!loading && totalElements > 0 ? `${totalElements} total` : undefined}
              >
                {loading ? (
                  <p className="p-5 text-sm font-bold text-black">Loading complaints...</p>
                ) : complaints.length === 0 ? (
                  <p className="p-6 text-center text-sm font-bold text-black">
                    No complaints submitted yet.
                  </p>
                ) : (
                  <ul className="divide-y-[0.1875rem] divide-black">
                    {complaints.map((c) => (
                      <li key={c.id} className="p-4 sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-base font-black text-black break-words">
                              {c.title}
                            </h3>
                            <p className="text-xs font-bold text-black/75">
                              Flat {c.flatLabel} · {c.locationZone}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <span className="neo-tag bg-[#E9E6DC]">
                              {formatEnumLabel(c.category)}
                            </span>
                            <span className={`neo-tag ${neoUrgencyClass(c.urgency)}`}>
                              {formatEnumLabel(c.urgency)}
                            </span>
                            <span className={`neo-tag ${neoStatusClass(c.status)}`}>
                              {formatEnumLabel(c.status)}
                            </span>
                          </div>
                        </div>
                        {c.description && (
                          <p className="mt-2 max-w-[65ch] text-sm font-medium text-black">
                            {c.description}
                          </p>
                        )}
                        {c.resolutionNotes && (
                          <p className="mt-2 max-w-[65ch] border-[0.125rem] border-black bg-[#E9E6DC] px-3 py-2 text-xs font-bold text-black">
                            Admin note: {c.resolutionNotes}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </NeoWindow>

              {!loading && totalPages > 1 && (
                <nav
                  aria-label="Complaints pagination"
                  className="flex items-center justify-between gap-2 pt-1"
                >
                  <button
                    type="button"
                    disabled={page <= 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="neo-btn bg-white px-4 text-sm"
                  >
                    Previous
                  </button>
                  <span className="text-sm font-black text-black">
                    Page {page + 1} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page + 1 >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="neo-btn bg-white px-4 text-sm"
                  >
                    Next
                  </button>
                </nav>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
