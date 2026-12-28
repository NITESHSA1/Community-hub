import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  DEFAULT_PAGE_SIZE,
  createVisitor,
  generateIdempotencyKey,
  listFlats,
  listVisitors,
} from '../api';
import {
  formatRemainingSeconds,
  visitorStatusLabel,
  type FlatOption,
  type NotificationEventEnvelope,
  type UserSummary,
  type VisitorDto,
  type VisitorEventEnvelope,
  type VisitorStatus,
} from '../types';
import { connectStompDestinations, type WsConnectionStatus } from '../ws';
import { AnnouncementsPanel } from './AnnouncementsPanel';
import { NeoWindow } from './NeoWindow';
import { NotificationBell } from './NotificationBell';

interface GuardViewProps {
  token: string;
  user: UserSummary;
  onLogout: () => void;
}

type GuardTab = 'visitors' | 'announcements';

const PURPOSE_PRESETS = ['Guest', 'Delivery', 'Cab'];

function mergeVisitor(list: VisitorDto[], incoming: VisitorDto): VisitorDto[] {
  const existingIdx = list.findIndex((item) => item.id === incoming.id);
  if (existingIdx >= 0) {
    const existing = list[existingIdx];
    if (incoming.version < existing.version) {
      return list;
    }
    const copy = [...list];
    copy[existingIdx] = incoming;
    return copy;
  }
  return [incoming, ...list].slice(0, DEFAULT_PAGE_SIZE);
}

function neoVisitorBadgeClass(status: VisitorStatus): string {
  switch (status) {
    case 'PENDING':
      return 'bg-[#FFE500]';
    case 'APPROVED':
      return 'bg-[#22D3C5]';
    case 'REJECTED':
      return 'bg-[#FF6B6B]';
    case 'EXPIRED_NO_REPLY':
      return 'bg-[#FF6B6B]';
  }
}

export function GuardView({ token, user, onLogout }: GuardViewProps) {
  const [activeTab, setActiveTab] = useState<GuardTab>('visitors');
  const [incomingNotification, setIncomingNotification] = useState<NotificationEventEnvelope | null>(null);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [flats, setFlats] = useState<FlatOption[]>([]);
  const [flatsError, setFlatsError] = useState<string | null>(null);
  const [visitors, setVisitors] = useState<VisitorDto[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [visitorName, setVisitorName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [flatId, setFlatId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'info' | 'alert'>('info');

  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const requestSeqRef = useRef(0);
  const pageRef = useRef(page);
  pageRef.current = page;

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function loadVisitors(targetPage: number, signal?: AbortSignal) {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await listVisitors(
        token,
        { page: targetPage, size: DEFAULT_PAGE_SIZE },
        signal
      );
      if (signal?.aborted || seq !== requestSeqRef.current) return;
      setVisitors(result.content);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotalElements(result.totalElements);
    } catch (err) {
      if (signal?.aborted || seq !== requestSeqRef.current) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'Could not load visitor requests.');
    } finally {
      if (!signal?.aborted && seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setFlatsError(null);
    listFlats(token, controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return;
        setFlats(options);
        setFlatId((prev) =>
          prev && options.some((o) => String(o.id) === prev)
            ? prev
            : options[0]
              ? String(options[0].id)
              : ''
        );
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          onLogout();
          return;
        }
        setFlatsError(err instanceof ApiError ? err.message : 'Could not load flats.');
      });
    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    void loadVisitors(page, controller.signal);
    return () => controller.abort();
  }, [token, page]);

  useEffect(() => {
    const handleFocus = () => {
      void loadVisitors(pageRef.current);
    };
    window.addEventListener('focus', handleFocus);

    const disconnect = connectStompDestinations({
      token,
      subscriptions: [
        {
          destination: `/topic/gates/${user.communityId}/visitors`,
          onMessage: (body) => {
            try {
              const event = JSON.parse(body) as VisitorEventEnvelope;
              if (!event || !event.payload || typeof event.payload.id !== 'number') {
                return;
              }
              const incoming = event.payload;
              if (pageRef.current === 0) {
                setVisitors((prev) => {
                  const existed = prev.some((v) => v.id === incoming.id);
                  if (!existed) {
                    setTotalElements((count) => count + 1);
                  }
                  return mergeVisitor(prev, incoming);
                });
              } else {
                setVisitors((prev) =>
                  prev.some((v) => v.id === incoming.id) ? mergeVisitor(prev, incoming) : prev
                );
              }
              if (event.eventType === 'visitor.timeout') {
                setNoticeTone('alert');
                setNotice(
                  `No reply for ${incoming.visitorName} (${incoming.flatLabel}). Call the resident to confirm entry.`
                );
              }
            } catch {
              // ignore malformed frames; REST remains source of truth
            }
          },
        },
        {
          destination: `/topic/users/${user.id}/notifications`,
          onMessage: (body) => {
            try {
              const parsed = JSON.parse(body) as NotificationEventEnvelope;
              if (parsed && parsed.notification && typeof parsed.notification.id === 'number') {
                setIncomingNotification(parsed);
              }
            } catch {
              // ignore malformed frames; REST remains source of truth
            }
          },
        },
      ],
      onStatusChange: setWsStatus,
      onReconnect: () => {
        setReconnectSeq((s) => s + 1);
        void loadVisitors(pageRef.current);
      },
      onAuthError: onLogout,
    });

    return () => {
      window.removeEventListener('focus', handleFocus);
      disconnect();
    };
  }, [token, user.id, user.communityId]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setNotice(null);

    const trimmedName = visitorName.trim();
    const trimmedPurpose = purpose.trim();
    const numericFlatId = Number(flatId);

    if (!trimmedName || !trimmedPurpose || !numericFlatId) {
      setSubmitError('Visitor name, purpose, and flat are required.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createVisitor(
        token,
        {
          flatId: numericFlatId,
          visitorName: trimmedName,
          purpose: trimmedPurpose,
        },
        idempotencyKeyRef.current
      );
      idempotencyKeyRef.current = generateIdempotencyKey();
      setVisitorName('');
      setPurpose('');
      setNoticeTone('info');
      setNotice(`Sent approval request to Flat ${created.flatLabel} for ${created.visitorName}.`);
      if (page === 0) {
        setVisitors((prev) => {
          const existed = prev.some((v) => v.id === created.id);
          if (!existed) {
            setTotalElements((count) => count + 1);
          }
          return mergeVisitor(prev, created);
        });
      } else {
        setPage(0);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setSubmitError(err instanceof ApiError ? err.message : 'Could not register visitor.');
    } finally {
      setSubmitting(false);
    }
  }

  const wsLabel =
    wsStatus === 'connected' ? 'Live' : wsStatus === 'reconnecting' ? 'Reconnecting' : 'Connecting';
  const wsClass =
    wsStatus === 'connected'
      ? 'bg-[#22D3C5]'
      : wsStatus === 'reconnecting'
        ? 'bg-[#FFE500]'
        : 'bg-[#E9E6DC]';

  return (
    <div className="neo-page min-h-screen">
      <header className="border-b-[0.1875rem] border-black bg-white">
        <div className="neo-container flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block border-[0.125rem] border-black bg-[#FFE500] px-2 py-0.5 text-xs font-black text-black">
                CommunityHub · Gate
              </span>
              <span className={`neo-tag ${wsClass}`}>{wsLabel}</span>
            </div>
            <h1 className="mt-1 truncate text-lg font-black tracking-tight text-black">
              {user.fullName}
            </h1>
          </div>

          {/* Single responsive nav: inline in header on sm+, fixed bottom bar on phones */}
          <nav
            aria-label="Guard sections"
            className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 gap-2 border-t-[0.1875rem] border-black bg-white p-2 sm:static sm:flex sm:gap-2 sm:border-t-0 sm:bg-transparent sm:p-0"
          >
            <button
              type="button"
              aria-current={activeTab === 'visitors' ? 'page' : undefined}
              onClick={() => setActiveTab('visitors')}
              className={`min-h-[2.75rem] rounded-[0.125rem] border-[0.15625rem] border-black px-4 text-sm font-extrabold text-black focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.5rem] ${
                activeTab === 'visitors'
                  ? 'bg-[#FFE500] sm:shadow-[0.1875rem_0.1875rem_0_#000]'
                  : 'bg-white hover:bg-[#E9E6DC]'
              }`}
            >
              Visitors
            </button>
            <button
              type="button"
              aria-current={activeTab === 'announcements' ? 'page' : undefined}
              onClick={() => setActiveTab('announcements')}
              className={`min-h-[2.75rem] rounded-[0.125rem] border-[0.15625rem] border-black px-4 text-sm font-extrabold text-black focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.5rem] ${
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
        {/* Large page heading kept on phones only; desktop uses header tabs */}
        <h2 className="neo-display text-3xl text-black sm:hidden">
          Gate{' '}
          <mark className="neo-highlight bg-[#22D3C5] text-black">
            {activeTab === 'visitors' ? 'desk' : 'notices'}
          </mark>
        </h2>

        {activeTab === 'announcements' ? (
          <AnnouncementsPanel token={token} canPost={false} onAuthError={onLogout} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(22rem,30%)_minmax(0,1fr)] lg:items-start">
            <NeoWindow title="Register visitor" accent="turquoise" heading>
              <div className="p-4 sm:p-5">
                <p className="text-sm font-medium text-black/80">
                  Send a live approval request to the resident of the destination flat.
                </p>

                <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
                  <div>
                    <label htmlFor="vis-name" className="block text-sm font-extrabold text-black">
                      Visitor name
                    </label>
                    <input
                      id="vis-name"
                      type="text"
                      maxLength={120}
                      value={visitorName}
                      onChange={(e) => setVisitorName(e.target.value)}
                      placeholder="e.g. Ravi Kumar"
                      className="neo-input mt-1 w-full px-3 text-base"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="vis-purpose" className="block text-sm font-extrabold text-black">
                      Purpose
                    </label>
                    <input
                      id="vis-purpose"
                      type="text"
                      maxLength={120}
                      value={purpose}
                      onChange={(e) => setPurpose(e.target.value)}
                      placeholder="e.g. Package delivery"
                      className="neo-input mt-1 w-full px-3 text-base"
                      required
                    />
                    {/* Small flat toggle chips — only Register visitor carries the heavy shadow */}
                    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Common reasons">
                      {PURPOSE_PRESETS.map((preset) => {
                        const selected = purpose === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setPurpose(preset)}
                            className={`min-h-[2.75rem] rounded-[0.125rem] border-[0.125rem] border-black px-3 text-xs font-extrabold text-black transition-colors focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.125rem] ${
                              selected
                                ? 'bg-[#FFE500]'
                                : 'bg-white hover:bg-[#E9E6DC]'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="vis-flat" className="block text-sm font-extrabold text-black">
                      Flat
                    </label>
                    <select
                      id="vis-flat"
                      value={flatId}
                      onChange={(e) => setFlatId(e.target.value)}
                      className="neo-input mt-1 w-full px-3 text-base"
                      required
                    >
                      {flats.length === 0 && <option value="">No flats available</option>}
                      {flats.map((flat) => (
                        <option key={flat.id} value={String(flat.id)}>
                          {flat.label}
                        </option>
                      ))}
                    </select>
                    {flatsError && (
                      <p role="alert" className="mt-1 text-sm font-bold text-black">
                        {flatsError}
                      </p>
                    )}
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
                      role={noticeTone === 'alert' ? 'alert' : 'status'}
                      className={`border-[0.15625rem] border-black px-3 py-2 text-sm font-black text-black ${
                        noticeTone === 'alert' ? 'bg-[#FF6B6B]' : 'bg-[#22D3C5]'
                      }`}
                    >
                      {notice}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || flats.length === 0}
                    className="neo-btn w-full bg-[#FFE500] px-5 text-sm"
                  >
                    {submitting ? 'Sending request...' : 'Register visitor'}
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
                title="Recent visitor requests"
                accent="yellow"
                heading
                meta={!loading && totalElements > 0 ? `${totalElements} total` : undefined}
              >
                {loading ? (
                  <p className="p-5 text-sm font-bold text-black">Loading visitor requests...</p>
                ) : visitors.length === 0 ? (
                  <p className="p-6 text-center text-sm font-bold text-black">
                    No visitor requests yet. Register an arriving visitor on the left.
                  </p>
                ) : (
                  <ul className="divide-y-[0.1875rem] divide-black">
                    {visitors.map((v) => {
                      const isExpired = v.status === 'EXPIRED_NO_REPLY';
                      return (
                        <li
                          key={v.id}
                          className={`p-4 sm:p-5 ${isExpired ? 'bg-[#FF6B6B]/25' : 'bg-white'}`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-base font-black text-black break-words">
                                {v.visitorName}
                              </h3>
                              <p className="mt-0.5 text-sm font-bold text-black">
                                {v.purpose} for Flat {v.flatLabel}
                              </p>
                            </div>
                            <span className={`neo-tag ${neoVisitorBadgeClass(v.status)}`}>
                              {visitorStatusLabel(v.status)}
                            </span>
                          </div>

                          {v.status === 'PENDING' && (
                            <p className="mt-2 inline-block border-[0.125rem] border-black bg-[#FFE500] px-2 py-0.5 text-xs font-black text-black">
                              {formatRemainingSeconds(v.expiresAt, nowMs)}
                            </p>
                          )}

                          {isExpired && (
                            <p
                              role="alert"
                              className="mt-3 max-w-[65ch] border-[0.125rem] border-black bg-white px-3 py-2 text-sm font-bold text-black"
                            >
                              {v.actionHint ?? 'No reply received. Call the resident to confirm entry.'}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </NeoWindow>

              {!loading && totalPages > 1 && (
                <nav
                  aria-label="Visitor requests pagination"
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
