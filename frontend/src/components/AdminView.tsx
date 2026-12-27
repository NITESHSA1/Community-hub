import { useEffect, useRef, useState } from 'react';
import {
  ApiError,
  DEFAULT_PAGE_SIZE,
  fetchComplaintSummary,
  listComplaints,
  updateComplaint,
} from '../api';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  COMPLAINT_URGENCIES,
  allowedNextStatuses,
  urgencyBadgeClass,
  type ComplaintCategory,
  type ComplaintDto,
  type ComplaintStatus,
  type ComplaintSummaryDto,
  type ComplaintUrgency,
  type NotificationEventEnvelope,
  type SummaryPeriod,
  type UserSummary,
} from '../types';
import { connectStompDestinations } from '../ws';
import { AnnouncementsPanel } from './AnnouncementsPanel';
import { NotificationBell } from './NotificationBell';

interface AdminViewProps {
  token: string;
  user: UserSummary;
  onLogout: () => void;
}

interface DraftEdit {
  category: ComplaintCategory;
  urgency: ComplaintUrgency;
  status: ComplaintStatus;
  resolutionNotes: string;
  dirty: boolean;
}

const SUMMARY_PERIODS: Array<{ value: SummaryPeriod; label: string }> = [
  { value: 'TODAY', label: 'Today' },
  { value: 'WEEK', label: 'This week' },
  { value: 'MONTH', label: 'This month' },
];

type AdminTab = 'complaints' | 'announcements';

export function AdminView({ token, user, onLogout }: AdminViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('complaints');
  const [incomingNotification, setIncomingNotification] = useState<NotificationEventEnvelope | null>(null);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [complaints, setComplaints] = useState<ComplaintDto[]>([]);
  const [drafts, setDrafts] = useState<Record<number, DraftEdit>>({});
  const [filterStatus, setFilterStatus] = useState<ComplaintStatus | ''>('');
  const [filterCategory, setFilterCategory] = useState<ComplaintCategory | ''>('');
  const [filterUrgency, setFilterUrgency] = useState<ComplaintUrgency | ''>('');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [summaryPeriod, setSummaryPeriod] = useState<SummaryPeriod>('TODAY');
  const [summary, setSummary] = useState<ComplaintSummaryDto | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryRefreshKey, setSummaryRefreshKey] = useState(0);

  const requestSeqRef = useRef(0);
  const summarySeqRef = useRef(0);

  async function loadSummary(period: SummaryPeriod, signal?: AbortSignal) {
    const seq = ++summarySeqRef.current;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const result = await fetchComplaintSummary(token, period, signal);
      if (signal?.aborted || seq !== summarySeqRef.current) return;
      setSummary(result);
    } catch (err) {
      if (signal?.aborted || seq !== summarySeqRef.current) return;
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setSummaryError(err instanceof ApiError ? err.message : 'Could not load summary.');
    } finally {
      if (!signal?.aborted && seq === summarySeqRef.current) {
        setSummaryLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadSummary(summaryPeriod, controller.signal);
    return () => {
      controller.abort();
    };
  }, [token, summaryPeriod, summaryRefreshKey]);

  useEffect(() => {
    const disconnect = connectStompDestinations({
      token,
      onReconnect: () => setReconnectSeq((s) => s + 1),
      onAuthError: onLogout,
      subscriptions: [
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
    });
    return () => disconnect();
  }, [token, user.id]);

  async function load(
    status: ComplaintStatus | '',
    category: ComplaintCategory | '',
    urgency: ComplaintUrgency | '',
    targetPage: number,
    signal?: AbortSignal
  ) {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await listComplaints(
        token,
        { status, category, urgency, page: targetPage, size: DEFAULT_PAGE_SIZE },
        signal
      );
      if (signal?.aborted || seq !== requestSeqRef.current) return;
      setComplaints(result.content);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotalElements(result.totalElements);
      // Preserve any unsaved drafts when filters or pages change.
      setDrafts((prev) => {
        const next: Record<number, DraftEdit> = { ...prev };
        for (const c of result.content) {
          if (!next[c.id]?.dirty) {
            next[c.id] = {
              category: c.category,
              urgency: c.urgency,
              status: c.status,
              resolutionNotes: c.resolutionNotes ?? '',
              dirty: false,
            };
          }
        }
        return next;
      });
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
    void load(filterStatus, filterCategory, filterUrgency, page, controller.signal);
    return () => {
      controller.abort();
    };
  }, [token, filterStatus, filterCategory, filterUrgency, page]);

  async function handleSave(complaint: ComplaintDto) {
    const draft = drafts[complaint.id];
    if (!draft) return;

    const trimmedNotes = draft.resolutionNotes.trim();
    if (draft.resolutionNotes.length > 0 && !trimmedNotes) {
      setSaveError(`Complaint #${complaint.id}: resolution notes cannot be only whitespace.`);
      return;
    }

    setSavingId(complaint.id);
    setSaveError(null);
    setSavedNotice(null);
    try {
      const payload: {
        category: ComplaintCategory;
        urgency: ComplaintUrgency;
        status: ComplaintStatus;
        resolutionNotes?: string;
        version: number;
      } = {
        category: draft.category,
        urgency: draft.urgency,
        status: draft.status,
        version: complaint.version,
      };
      // Only send resolutionNotes when non-empty so null never wipes existing notes.
      if (trimmedNotes) {
        payload.resolutionNotes = trimmedNotes;
      }

      const updated = await updateComplaint(token, complaint.id, payload);
      setComplaints((prev) => prev.map((c) => (c.id === complaint.id ? updated : c)));
      setDrafts((prev) => ({
        ...prev,
        [complaint.id]: {
          category: updated.category,
          urgency: updated.urgency,
          status: updated.status,
          resolutionNotes: updated.resolutionNotes ?? '',
          dirty: false,
        },
      }));
      setSavedNotice(`Updated complaint #${complaint.id}.`);
      setSummaryRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onLogout();
        return;
      }
      setSaveError(err instanceof ApiError ? err.message : 'Could not update complaint.');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
              CommunityHub · Admin
            </p>
            <h1 className="truncate text-lg font-bold text-slate-900">{user.fullName}</h1>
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

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <nav aria-label="Admin sections" className="flex gap-2 border-b border-slate-200">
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
          <AnnouncementsPanel token={token} canPost onAuthError={onLogout} />
        ) : (
          <>
        <section
          aria-label="Complaints summary"
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Summary</h2>
              {summary && (
                <p className="text-xs text-slate-500">
                  {summary.totalCount} raised · {summary.openCount} currently open · {summary.timezone}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Summary period">
              {SUMMARY_PERIODS.map((p) => {
                const active = summaryPeriod === p.value;
                return (
                  <button
                    key={p.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSummaryPeriod(p.value)}
                    className={`min-h-[40px] rounded-lg border px-3 text-sm font-medium ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {summaryError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {summaryError}
            </div>
          )}

          {summaryLoading && !summary ? (
            <p className="text-sm text-slate-500">Loading summary...</p>
          ) : (
            summary && (
              <>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <h3 className="text-xs font-semibold text-slate-700">By category</h3>
                    <dl className="mt-2 space-y-1 text-xs">
                      {Object.entries(summary.byCategory).map(([key, count]) => (
                        <div key={key} className="flex items-center justify-between gap-2">
                          <dt className="text-slate-600">{key}</dt>
                          <dd className="font-semibold text-slate-900">{count}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <h3 className="text-xs font-semibold text-slate-700">By status</h3>
                    <dl className="mt-2 space-y-1 text-xs">
                      {Object.entries(summary.byStatus).map(([key, count]) => (
                        <div key={key} className="flex items-center justify-between gap-2">
                          <dt className="text-slate-600">{key}</dt>
                          <dd className="font-semibold text-slate-900">{count}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <h3 className="text-xs font-semibold text-slate-700">By urgency</h3>
                    <dl className="mt-2 space-y-1 text-xs">
                      {Object.entries(summary.byUrgency).map(([key, count]) => (
                        <div key={key} className="flex items-center justify-between gap-2">
                          <dt className="text-slate-600">{key}</dt>
                          <dd className="font-semibold text-slate-900">{count}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Open issues ({summary.openCount})
                  </h3>
                  {summary.openIssues.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">No open issues.</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-slate-100">
                      {summary.openIssues.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-teal-700">#{item.id}</span>{' '}
                            <span className="font-semibold text-slate-900">{item.title}</span>{' '}
                            <span className="text-slate-500">
                              · Flat {item.flatLabel} · {item.category}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <span
                              className={`rounded-full px-2 py-0.5 font-medium ${urgencyBadgeClass(item.urgency)}`}
                            >
                              {item.urgency}
                            </span>
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                              {item.status}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )
          )}
        </section>

        <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
          <div>
            <label htmlFor="filter-status" className="block text-xs font-medium text-slate-600">
              Filter by status
            </label>
            <select
              id="filter-status"
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as ComplaintStatus | '');
                setPage(0);
              }}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">All statuses</option>
              {COMPLAINT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600">
              Filter by category
            </label>
            <select
              id="filter-category"
              value={filterCategory}
              onChange={(e) => {
                setFilterCategory(e.target.value as ComplaintCategory | '');
                setPage(0);
              }}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">All categories</option>
              {COMPLAINT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-urgency" className="block text-xs font-medium text-slate-600">
              Filter by urgency
            </label>
            <select
              id="filter-urgency"
              value={filterUrgency}
              onChange={(e) => {
                setFilterUrgency(e.target.value as ComplaintUrgency | '');
                setPage(0);
              }}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              <option value="">All urgencies</option>
              {COMPLAINT_URGENCIES.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </section>

        {loadError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {loadError}
          </div>
        )}
        {saveError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {saveError}
          </div>
        )}
        {savedNotice && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {savedNotice}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading complaints...</p>
        ) : complaints.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            No complaints match the current filter.
          </div>
        ) : (
          <>
            <p className="text-xs text-slate-500">{totalElements} total</p>
            <ul className="space-y-4">
              {complaints.map((c) => {
                const draft = drafts[c.id] ?? {
                  category: c.category,
                  urgency: c.urgency,
                  status: c.status,
                  resolutionNotes: c.resolutionNotes ?? '',
                  dirty: false,
                };
                const categoryOptions =
                  c.category === 'UNCATEGORISED'
                    ? COMPLAINT_CATEGORIES
                    : COMPLAINT_CATEGORIES.filter((cat) => cat !== 'UNCATEGORISED');
                const statusOptions = allowedNextStatuses(c.status);
                return (
                  <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-teal-700">
                          #{c.id} · v{c.version} · Flat {c.flatLabel} · {c.locationZone}
                        </p>
                        <h2 className="font-semibold text-slate-900">{c.title}</h2>
                        <p className="text-xs text-slate-500">By {c.createdByName}</p>
                      </div>
                      {draft.dirty && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          Unsaved changes
                        </span>
                      )}
                    </div>
                    {c.description && <p className="mt-2 text-sm text-slate-700">{c.description}</p>}

                    <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
                      <div>
                        <label htmlFor={`cat-${c.id}`} className="block text-xs font-medium text-slate-600">
                          Category
                        </label>
                        <select
                          id={`cat-${c.id}`}
                          value={draft.category}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [c.id]: {
                                ...draft,
                                category: e.target.value as ComplaintCategory,
                                dirty: true,
                              },
                            }))
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                        >
                          {categoryOptions.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`urg-${c.id}`} className="block text-xs font-medium text-slate-600">
                          Urgency
                        </label>
                        <select
                          id={`urg-${c.id}`}
                          value={draft.urgency}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [c.id]: {
                                ...draft,
                                urgency: e.target.value as ComplaintUrgency,
                                dirty: true,
                              },
                            }))
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                        >
                          {COMPLAINT_URGENCIES.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`status-${c.id}`} className="block text-xs font-medium text-slate-600">
                          Status
                        </label>
                        <select
                          id={`status-${c.id}`}
                          value={draft.status}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [c.id]: {
                                ...draft,
                                status: e.target.value as ComplaintStatus,
                                dirty: true,
                              },
                            }))
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
                        >
                          {statusOptions.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <div className="flex items-center justify-between">
                          <label htmlFor={`notes-${c.id}`} className="block text-xs font-medium text-slate-600">
                            Resolution notes
                          </label>
                          <span className="text-xs text-slate-400">
                            {draft.resolutionNotes.length}/2000
                          </span>
                        </div>
                        <textarea
                          id={`notes-${c.id}`}
                          rows={2}
                          maxLength={2000}
                          value={draft.resolutionNotes}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [c.id]: {
                                ...draft,
                                resolutionNotes: e.target.value,
                                dirty: true,
                              },
                            }))
                          }
                          placeholder="Optional note for the resident"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="mt-3">
                      <button
                        type="button"
                        disabled={savingId === c.id}
                        onClick={() => void handleSave(c)}
                        className="min-h-[44px] w-full rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 sm:w-auto"
                      >
                        {savingId === c.id ? 'Saving...' : 'Save changes'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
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
          </>
        )}
      </main>
    </div>
  );
}
