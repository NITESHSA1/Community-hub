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
  formatEnumLabel,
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
import { NeoWindow } from './NeoWindow';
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

type AdminTab = 'complaints' | 'announcements';

const SUMMARY_PERIODS: Array<{ value: SummaryPeriod; label: string }> = [
  { value: 'TODAY', label: 'Today' },
  { value: 'WEEK', label: 'This week' },
  { value: 'MONTH', label: 'This month' },
];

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
        const next = { ...prev };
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

    setSaveError(null);
    setSavedNotice(null);

    const trimmedNotes = draft.resolutionNotes.trim();
    if (draft.resolutionNotes.length > 0 && !trimmedNotes) {
      setSaveError('Resolution notes cannot be only whitespace.');
      return;
    }

    setSavingId(complaint.id);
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
    <div className="neo-page min-h-screen">
      <header className="border-b-[0.1875rem] border-black bg-white">
        <div className="neo-container flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <span className="inline-block border-[0.125rem] border-black bg-[#B08CFF] px-2 py-0.5 text-xs font-black text-black">
              CommunityHub · Admin
            </span>
            <h1 className="mt-1 truncate text-lg font-black tracking-tight text-black">
              {user.fullName}
            </h1>
          </div>

          {/* Single responsive nav: inline in header on sm+, fixed bottom bar on phones */}
          <nav
            aria-label="Admin sections"
            className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 gap-2 border-t-[0.1875rem] border-black bg-white p-2 sm:static sm:flex sm:gap-2 sm:border-t-0 sm:bg-transparent sm:p-0"
          >
            <button
              type="button"
              aria-current={activeTab === 'complaints' ? 'page' : undefined}
              onClick={() => setActiveTab('complaints')}
              className={`min-h-[2.75rem] rounded-[0.125rem] border-[0.15625rem] border-black px-4 text-sm font-extrabold text-black focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.5rem] ${
                activeTab === 'complaints'
                  ? 'bg-[#FFE500] sm:shadow-[0.1875rem_0.1875rem_0_#000]'
                  : 'bg-white hover:bg-[#E9E6DC]'
              }`}
            >
              Complaints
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
          Admin{' '}
          <mark className="neo-highlight bg-[#FFE500] text-black">
            {activeTab === 'complaints' ? 'desk' : 'notices'}
          </mark>
        </h2>

        {activeTab === 'announcements' ? (
          <AnnouncementsPanel token={token} canPost onAuthError={onLogout} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(22rem,30%)_minmax(0,1fr)] lg:items-start">
            <div className="min-w-0 space-y-5">
              <NeoWindow
                title="Summary"
                accent="turquoise"
                heading
                meta={summary ? `${summary.totalCount} raised · ${summary.openCount} currently open` : undefined}
                ariaLabel="Complaints summary"
              >
                <div className="space-y-4 p-4">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Summary period">
                    {SUMMARY_PERIODS.map((p) => {
                      const active = summaryPeriod === p.value;
                      return (
                        <button
                          key={p.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSummaryPeriod(p.value)}
                          className={`min-h-[2.75rem] rounded-[0.125rem] border-[0.125rem] border-black px-3 text-xs font-extrabold text-black focus-visible:outline focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-black sm:min-h-[2.125rem] ${
                            active ? 'bg-[#FFE500]' : 'bg-white hover:bg-[#E9E6DC]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>

                  {summaryError && (
                    <div
                      role="alert"
                      className="border-[0.15625rem] border-black bg-[#FF6B6B] px-3 py-2 text-sm font-bold text-black"
                    >
                      {summaryError}
                    </div>
                  )}

                  {summaryLoading && !summary ? (
                    <p className="text-sm font-bold text-black">Loading summary...</p>
                  ) : (
                    summary && (
                      <>
                        {/* Single divided ledger table instead of identical stat cards */}
                        <div className="divide-y-[0.15625rem] divide-black border-[0.15625rem] border-black bg-white">
                          <div className="p-3">
                            <h3 className="inline-block bg-[#FFE500] px-1.5 py-0.5 text-xs font-black text-black">
                              By category
                            </h3>
                            <dl className="mt-2 divide-y divide-black/20 text-xs">
                              {Object.entries(summary.byCategory).map(([key, count]) => (
                                <div key={key} className="flex items-center justify-between gap-2 py-1">
                                  <dt className="font-semibold text-black">{formatEnumLabel(key)}</dt>
                                  <dd className="font-black text-black tabular-nums">{count}</dd>
                                </div>
                              ))}
                            </dl>
                          </div>

                          <div className="grid grid-cols-2 divide-x-[0.15625rem] divide-black">
                            <div className="p-3">
                              <h3 className="inline-block bg-[#22D3C5] px-1.5 py-0.5 text-xs font-black text-black">
                                By status
                              </h3>
                              <dl className="mt-2 divide-y divide-black/20 text-xs">
                                {Object.entries(summary.byStatus).map(([key, count]) => (
                                  <div key={key} className="flex items-center justify-between gap-2 py-1">
                                    <dt className="font-semibold text-black">{formatEnumLabel(key)}</dt>
                                    <dd className="font-black text-black tabular-nums">{count}</dd>
                                  </div>
                                ))}
                              </dl>
                            </div>

                            <div className="p-3">
                              <h3 className="inline-block bg-[#B08CFF] px-1.5 py-0.5 text-xs font-black text-black">
                                By urgency
                              </h3>
                              <dl className="mt-2 divide-y divide-black/20 text-xs">
                                {Object.entries(summary.byUrgency).map(([key, count]) => (
                                  <div key={key} className="flex items-center justify-between gap-2 py-1">
                                    <dt className="font-semibold text-black">{formatEnumLabel(key)}</dt>
                                    <dd className="font-black text-black tabular-nums">{count}</dd>
                                  </div>
                                ))}
                              </dl>
                            </div>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-xs font-black text-black">
                              Open issues ({summary.openCount})
                            </h3>
                            <span className="text-[0.6875rem] font-bold text-black/70">
                              {summary.timezone}
                            </span>
                          </div>
                          {summary.openIssues.length === 0 ? (
                            <p className="mt-2 text-xs font-medium text-black">No open issues.</p>
                          ) : (
                            <div className="mt-2 border-[0.15625rem] border-black">
                              <table className="w-full border-collapse text-left text-xs">
                                <thead className="border-b-[0.15625rem] border-black bg-[#E9E6DC] text-black">
                                  <tr>
                                    <th className="px-2.5 py-1.5 font-black">ID</th>
                                    <th className="px-2.5 py-1.5 font-black">Issue</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y-[0.125rem] divide-black bg-white">
                                  {summary.openIssues.map((item) => (
                                    <tr key={item.id} className="hover:bg-[#FFFBD1]">
                                      <td className="px-2.5 py-2 align-top font-black text-black tabular-nums">
                                        #{item.id}
                                      </td>
                                      <td className="px-2.5 py-2 font-bold text-black">
                                        <span>{item.title}</span>
                                        <span className="mt-0.5 block text-[0.6875rem] font-medium text-black/75">
                                          Flat {item.flatLabel} · {formatEnumLabel(item.category)}
                                        </span>
                                        <div className="mt-1 flex flex-wrap gap-1">
                                          <span className={`neo-tag ${neoUrgencyClass(item.urgency)}`}>
                                            {formatEnumLabel(item.urgency)}
                                          </span>
                                          <span className={`neo-tag ${neoStatusClass(item.status)}`}>
                                            {formatEnumLabel(item.status)}
                                          </span>
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </>
                    )
                  )}
                </div>
              </NeoWindow>

              <section
                aria-label="Complaint filters"
                className="grid gap-3 border-[0.1875rem] border-black bg-[#FFE500] p-4 shadow-[0.3125rem_0.3125rem_0_#000] sm:grid-cols-3 lg:grid-cols-1"
              >
                <div>
                  <label htmlFor="filter-status" className="block text-xs font-black text-black">
                    Filter by status
                  </label>
                  <select
                    id="filter-status"
                    value={filterStatus}
                    onChange={(e) => {
                      setFilterStatus(e.target.value as ComplaintStatus | '');
                      setPage(0);
                    }}
                    className="neo-input mt-1 w-full px-3 text-sm"
                  >
                    <option value="">All statuses</option>
                    {COMPLAINT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {formatEnumLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="filter-category" className="block text-xs font-black text-black">
                    Filter by category
                  </label>
                  <select
                    id="filter-category"
                    value={filterCategory}
                    onChange={(e) => {
                      setFilterCategory(e.target.value as ComplaintCategory | '');
                      setPage(0);
                    }}
                    className="neo-input mt-1 w-full px-3 text-sm"
                  >
                    <option value="">All categories</option>
                    {COMPLAINT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {formatEnumLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="filter-urgency" className="block text-xs font-black text-black">
                    Filter by urgency
                  </label>
                  <select
                    id="filter-urgency"
                    value={filterUrgency}
                    onChange={(e) => {
                      setFilterUrgency(e.target.value as ComplaintUrgency | '');
                      setPage(0);
                    }}
                    className="neo-input mt-1 w-full px-3 text-sm"
                  >
                    <option value="">All urgencies</option>
                    {COMPLAINT_URGENCIES.map((u) => (
                      <option key={u} value={u}>
                        {formatEnumLabel(u)}
                      </option>
                    ))}
                  </select>
                </div>
              </section>
            </div>

            <div className="min-w-0 space-y-4">
              {loadError && (
                <div
                  role="alert"
                  className="border-[0.1875rem] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[0.25rem_0.25rem_0_#000]"
                >
                  {loadError}
                </div>
              )}
              {saveError && (
                <div
                  role="alert"
                  className="border-[0.1875rem] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[0.25rem_0.25rem_0_#000]"
                >
                  {saveError}
                </div>
              )}
              {savedNotice && (
                <div
                  role="status"
                  className="border-[0.1875rem] border-black bg-[#22D3C5] px-4 py-2.5 text-sm font-black text-black shadow-[0.25rem_0.25rem_0_#000]"
                >
                  {savedNotice}
                </div>
              )}

              <NeoWindow
                title="Complaint queue"
                accent="purple"
                heading
                meta={!loading && totalElements > 0 ? `${totalElements} total` : undefined}
                ariaLabel="Complaint queue"
              >
                {loading ? (
                  <p className="p-5 text-sm font-bold text-black">Loading complaints...</p>
                ) : complaints.length === 0 ? (
                  <p className="p-6 text-center text-sm font-bold text-black">
                    No complaints match the current filter.
                  </p>
                ) : (
                  <ul className="divide-y-[0.1875rem] divide-black">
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
                        <li key={c.id} className="p-4 transition-colors hover:bg-[#FFFDF0] sm:p-5">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="neo-tag bg-[#E9E6DC] tabular-nums">
                                    #{c.id} · v{c.version}
                                  </span>
                                  <span className="neo-tag bg-[#22D3C5]">Flat {c.flatLabel}</span>
                                  {draft.dirty && (
                                    <span className="neo-tag bg-[#FFE500]">Unsaved changes</span>
                                  )}
                                </div>
                                <h2 className="mt-1.5 text-lg font-black leading-snug text-black break-words">
                                  {c.title}
                                </h2>
                                <p className="text-xs font-bold text-black/80">
                                  {c.locationZone} · By {c.createdByName}
                                </p>
                              </div>
                            </div>

                            {c.description && (
                              <p className="max-w-[65ch] text-sm font-medium text-black">
                                {c.description}
                              </p>
                            )}

                            <div className="grid max-w-[48rem] gap-3 border-t-[0.125rem] border-black pt-3 sm:grid-cols-3">
                              <div>
                                <label
                                  htmlFor={`cat-${c.id}`}
                                  className="block text-xs font-black text-black"
                                >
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
                                  className="neo-input mt-1 w-full px-2 text-xs font-bold"
                                >
                                  {categoryOptions.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {formatEnumLabel(cat)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label
                                  htmlFor={`urg-${c.id}`}
                                  className="block text-xs font-black text-black"
                                >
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
                                  className="neo-input mt-1 w-full px-2 text-xs font-bold"
                                >
                                  {COMPLAINT_URGENCIES.map((u) => (
                                    <option key={u} value={u}>
                                      {formatEnumLabel(u)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label
                                  htmlFor={`status-${c.id}`}
                                  className="block text-xs font-black text-black"
                                >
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
                                  className="neo-input mt-1 w-full px-2 text-xs font-bold"
                                >
                                  {statusOptions.map((st) => (
                                    <option key={st} value={st}>
                                      {formatEnumLabel(st)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="sm:col-span-3">
                                <div className="flex items-center justify-between">
                                  <label
                                    htmlFor={`notes-${c.id}`}
                                    className="block text-xs font-black text-black"
                                  >
                                    Resolution notes
                                  </label>
                                  <span className="text-xs font-bold text-black/70 tabular-nums">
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
                                  className="neo-input mt-1 w-full px-3 py-2 text-sm"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <button
                                  type="button"
                                  disabled={savingId === c.id}
                                  onClick={() => void handleSave(c)}
                                  className="neo-btn w-full bg-[#FFE500] px-5 text-sm sm:w-auto"
                                >
                                  {savingId === c.id ? 'Saving...' : 'Save changes'}
                                </button>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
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
