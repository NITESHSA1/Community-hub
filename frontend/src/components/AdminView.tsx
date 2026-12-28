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
      <header className="border-b-[3px] border-black bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0">
            <span className="inline-block border-2 border-black bg-[#B08CFF] px-2 py-0.5 text-xs font-black text-black">
              CommunityHub · Admin
            </span>
            <h1 className="mt-1 truncate text-xl font-black tracking-tight text-black">
              {user.fullName}
            </h1>
          </div>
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

      <main className="mx-auto max-w-5xl space-y-6 px-4 pb-24 pt-6 sm:pb-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="neo-display text-3xl text-black sm:text-4xl">
            Admin{' '}
            <mark className="neo-highlight bg-[#FFE500] text-black">
              {activeTab === 'complaints' ? 'desk' : 'notices'}
            </mark>
          </h2>

          {/* Single responsive nav: top tabs on desktop, bottom bar on phones */}
          <nav
            aria-label="Admin sections"
            className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 gap-2 border-t-[3px] border-black bg-white p-2 sm:static sm:flex sm:gap-2.5 sm:border-t-0 sm:bg-transparent sm:p-0"
          >
            <button
              type="button"
              aria-current={activeTab === 'complaints' ? 'page' : undefined}
              onClick={() => setActiveTab('complaints')}
              className={`neo-btn px-4 text-sm ${
                activeTab === 'complaints' ? 'bg-[#FFE500]' : 'bg-white'
              }`}
            >
              Complaints
            </button>
            <button
              type="button"
              aria-current={activeTab === 'announcements' ? 'page' : undefined}
              onClick={() => setActiveTab('announcements')}
              className={`neo-btn px-4 text-sm ${
                activeTab === 'announcements' ? 'bg-[#FFE500]' : 'bg-white'
              }`}
            >
              Announcements
            </button>
          </nav>
        </div>

        {activeTab === 'announcements' ? (
          <AnnouncementsPanel token={token} canPost onAuthError={onLogout} />
        ) : (
          <>
            <NeoWindow title="complaints-summary" accent="turquoise" ariaLabel="Complaints summary">
              <div className="space-y-5 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-black tracking-tight text-black">Summary</h2>
                    {summary && (
                      <p className="mt-1 text-sm font-bold text-black">
                        {summary.totalCount} raised · {summary.openCount} currently open ·{' '}
                        {summary.timezone}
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
                          className={`neo-btn px-3 text-xs sm:text-sm ${
                            active ? 'bg-[#FFE500]' : 'bg-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {summaryError && (
                  <div
                    role="alert"
                    className="border-[2.5px] border-black bg-[#FF6B6B] px-3 py-2 text-sm font-bold text-black"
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
                      <div className="grid divide-y-[2.5px] divide-black border-[2.5px] border-black bg-white md:grid-cols-3 md:divide-x-[2.5px] md:divide-y-0">
                        <div className="p-3">
                          <h3 className="inline-block bg-[#FFE500] px-1.5 py-0.5 text-xs font-black text-black">
                            By category
                          </h3>
                          <dl className="mt-2 divide-y divide-black/25 text-xs">
                            {Object.entries(summary.byCategory).map(([key, count]) => (
                              <div key={key} className="flex items-center justify-between gap-2 py-1">
                                <dt className="font-semibold text-black">{formatEnumLabel(key)}</dt>
                                <dd className="font-black text-black tabular-nums">{count}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>

                        <div className="p-3">
                          <h3 className="inline-block bg-[#22D3C5] px-1.5 py-0.5 text-xs font-black text-black">
                            By status
                          </h3>
                          <dl className="mt-2 divide-y divide-black/25 text-xs">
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
                          <dl className="mt-2 divide-y divide-black/25 text-xs">
                            {Object.entries(summary.byUrgency).map(([key, count]) => (
                              <div key={key} className="flex items-center justify-between gap-2 py-1">
                                <dt className="font-semibold text-black">{formatEnumLabel(key)}</dt>
                                <dd className="font-black text-black tabular-nums">{count}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      </div>

                      <div>
                        <h3 className="text-sm font-black text-black">
                          Open issues ({summary.openCount})
                        </h3>
                        {summary.openIssues.length === 0 ? (
                          <p className="mt-2 text-sm font-medium text-black">No open issues.</p>
                        ) : (
                          <div className="mt-2 overflow-x-auto border-[2.5px] border-black">
                            <table className="w-full border-collapse text-left text-xs">
                              <thead className="border-b-[2.5px] border-black bg-[#E9E6DC] text-black">
                                <tr>
                                  <th className="px-3 py-2 font-black">ID</th>
                                  <th className="px-3 py-2 font-black">Issue</th>
                                  <th className="hidden px-3 py-2 font-black sm:table-cell">Flat</th>
                                  <th className="hidden px-3 py-2 font-black md:table-cell">Category</th>
                                  <th className="hidden px-3 py-2 font-black sm:table-cell">Urgency</th>
                                  <th className="hidden px-3 py-2 font-black sm:table-cell">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y-2 divide-black bg-white">
                                {summary.openIssues.map((item) => (
                                  <tr key={item.id} className="hover:bg-[#FFFBD1]">
                                    <td className="px-3 py-2 align-top font-black text-black tabular-nums">
                                      #{item.id}
                                    </td>
                                    <td className="px-3 py-2 font-bold text-black">
                                      <span>{item.title}</span>
                                      <span className="mt-0.5 block text-[11px] font-medium text-black/75 sm:hidden">
                                        Flat {item.flatLabel} · {formatEnumLabel(item.category)}
                                      </span>
                                      <div className="mt-1.5 flex flex-wrap gap-1.5 sm:hidden">
                                        <span className={`neo-tag ${neoUrgencyClass(item.urgency)}`}>
                                          {formatEnumLabel(item.urgency)}
                                        </span>
                                        <span className={`neo-tag ${neoStatusClass(item.status)}`}>
                                          {formatEnumLabel(item.status)}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="hidden px-3 py-2 font-bold text-black sm:table-cell">
                                      {item.flatLabel}
                                    </td>
                                    <td className="hidden px-3 py-2 font-semibold text-black md:table-cell">
                                      {formatEnumLabel(item.category)}
                                    </td>
                                    <td className="hidden px-3 py-2 sm:table-cell">
                                      <span className={`neo-tag ${neoUrgencyClass(item.urgency)}`}>
                                        {formatEnumLabel(item.urgency)}
                                      </span>
                                    </td>
                                    <td className="hidden px-3 py-2 sm:table-cell">
                                      <span className={`neo-tag ${neoStatusClass(item.status)}`}>
                                        {formatEnumLabel(item.status)}
                                      </span>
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
              className="grid gap-3 border-[3px] border-black bg-[#FFE500] p-4 shadow-[5px_5px_0_#000] sm:grid-cols-3"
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

            {loadError && (
              <div
                role="alert"
                className="border-[3px] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[4px_4px_0_#000]"
              >
                {loadError}
              </div>
            )}
            {saveError && (
              <div
                role="alert"
                className="border-[3px] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[4px_4px_0_#000]"
              >
                {saveError}
              </div>
            )}
            {savedNotice && (
              <div
                role="status"
                className="border-[3px] border-black bg-[#22D3C5] px-4 py-2.5 text-sm font-black text-black shadow-[4px_4px_0_#000]"
              >
                {savedNotice}
              </div>
            )}

            <NeoWindow
              title={loading ? 'complaint-queue' : `complaint-queue (${totalElements} total)`}
              accent="purple"
              ariaLabel="Complaint queue"
            >
              {loading ? (
                <p className="p-5 text-sm font-bold text-black">Loading complaints...</p>
              ) : complaints.length === 0 ? (
                <p className="p-6 text-center text-sm font-bold text-black">
                  No complaints match the current filter.
                </p>
              ) : (
                <ul className="divide-y-[3px] divide-black">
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
                        <div className="grid gap-4 lg:grid-cols-[1fr_1.35fr] lg:items-start">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="neo-tag bg-[#E9E6DC] tabular-nums">
                                #{c.id} · v{c.version}
                              </span>
                              <span className="neo-tag bg-[#22D3C5]">Flat {c.flatLabel}</span>
                              {draft.dirty && (
                                <span className="neo-tag bg-[#FFE500]">Unsaved changes</span>
                              )}
                            </div>
                            <h2 className="text-lg font-black leading-snug text-black break-words">
                              {c.title}
                            </h2>
                            <p className="text-xs font-bold text-black/80">
                              {c.locationZone} · By {c.createdByName}
                            </p>
                            {c.description && (
                              <p className="max-w-[60ch] pt-1 text-sm font-medium text-black">
                                {c.description}
                              </p>
                            )}
                          </div>

                          <div className="grid gap-3 border-t-2 border-black pt-3 sm:grid-cols-3 lg:border-l-2 lg:border-t-0 lg:pl-4 lg:pt-0">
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
                className="flex items-center justify-between gap-2 pt-2"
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
          </>
        )}
      </main>
    </div>
  );
}
