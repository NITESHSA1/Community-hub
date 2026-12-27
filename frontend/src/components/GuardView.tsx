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
  visitorStatusBadgeClass,
  visitorStatusLabel,
  type FlatOption,
  type NotificationEventEnvelope,
  type UserSummary,
  type VisitorDto,
  type VisitorEventEnvelope,
} from '../types';
import { connectStompDestinations, type WsConnectionStatus } from '../ws';
import { AnnouncementsPanel } from './AnnouncementsPanel';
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
  const wsDotClass =
    wsStatus === 'connected'
      ? 'bg-emerald-500'
      : wsStatus === 'reconnecting'
        ? 'bg-amber-500'
        : 'bg-slate-400';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-teal-700">CommunityHub gate</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-bold text-slate-900">{user.fullName}</h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                <span className={`h-2 w-2 rounded-full ${wsDotClass}`} aria-hidden="true" />
                {wsLabel}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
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

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <nav aria-label="Guard sections" className="flex gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('visitors')}
            className={`min-h-[44px] border-b-2 px-4 text-sm font-semibold ${
              activeTab === 'visitors'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Visitors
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
        ) : (
          <>
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Register visitor</h2>
          <p className="mt-1 text-sm text-slate-600">
            Send a live approval request to the resident of the destination flat.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            <div>
              <label htmlFor="vis-name" className="block text-sm font-medium text-slate-700">
                Visitor name
              </label>
              <input
                id="vis-name"
                type="text"
                maxLength={120}
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="e.g. Ravi Kumar"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                required
              />
            </div>

            <div>
              <label htmlFor="vis-purpose" className="block text-sm font-medium text-slate-700">
                Purpose
              </label>
              <input
                id="vis-purpose"
                type="text"
                maxLength={120}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Package delivery"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                required
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {PURPOSE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPurpose(preset)}
                    className={`min-h-[44px] rounded-lg border px-3.5 text-sm font-medium ${
                      purpose === preset
                        ? 'border-teal-700 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="vis-flat" className="block text-sm font-medium text-slate-700">
                Flat
              </label>
              <select
                id="vis-flat"
                value={flatId}
                onChange={(e) => setFlatId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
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
                <p role="alert" className="mt-1 text-sm text-red-700">
                  {flatsError}
                </p>
              )}
            </div>

            {submitError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {submitError}
              </div>
            )}
            {notice && (
              <div
                role={noticeTone === 'alert' ? 'alert' : 'status'}
                className={`rounded-lg border px-3 py-2 text-sm ${
                  noticeTone === 'alert'
                    ? 'border-rose-200 bg-rose-50 font-medium text-rose-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || flats.length === 0}
              className="min-h-[44px] w-full rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 sm:w-auto"
            >
              {submitting ? 'Sending request...' : 'Register visitor'}
            </button>
          </form>
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Recent visitor requests</h2>
            {totalElements > 0 && <p className="text-xs text-slate-500">{totalElements} total</p>}
          </div>

          {loadError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {loadError}
            </div>
          )}

          {loading ? (
            <p className="text-sm text-slate-500">Loading visitor requests...</p>
          ) : visitors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              No visitor requests yet. Register an arriving visitor above.
            </div>
          ) : (
            <ul className="space-y-3">
              {visitors.map((v) => {
                const isExpired = v.status === 'EXPIRED_NO_REPLY';
                return (
                  <li
                    key={v.id}
                    className={`rounded-xl border p-4 shadow-sm ${
                      isExpired ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900">{v.visitorName}</h3>
                        <p className="mt-0.5 text-sm text-slate-600">
                          {v.purpose} for Flat {v.flatLabel}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${visitorStatusBadgeClass(v.status)}`}
                      >
                        {visitorStatusLabel(v.status)}
                      </span>
                    </div>

                    {v.status === 'PENDING' && (
                      <p className="mt-2 text-xs font-medium text-amber-800">
                        {formatRemainingSeconds(v.expiresAt, nowMs)}
                      </p>
                    )}

                    {isExpired && (
                      <p
                        role="alert"
                        className="mt-3 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-800"
                      >
                        {v.actionHint ?? 'No reply received. Call the resident to confirm entry.'}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {!loading && totalPages > 1 && (
            <nav
              aria-label="Visitor requests pagination"
              className="flex items-center justify-between gap-2 pt-2"
            >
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
