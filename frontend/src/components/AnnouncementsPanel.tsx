import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  DEFAULT_PAGE_SIZE,
  createAnnouncement,
  generateIdempotencyKey,
  listAnnouncements,
} from '../api';
import {
  ANNOUNCEMENT_CATEGORIES,
  announcementCategoryBadgeClass,
  announcementCategoryLabel,
  type AnnouncementCategory,
  type AnnouncementDto,
} from '../types';

interface AnnouncementsPanelProps {
  token: string;
  canPost: boolean;
  onAuthError: () => void;
}

export function AnnouncementsPanel({ token, canPost, onAuthError }: AnnouncementsPanelProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>('GENERAL');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const seqRef = useRef(0);

  async function load(targetPage: number, signal?: AbortSignal) {
    const seq = ++seqRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await listAnnouncements(
        token,
        { page: targetPage, size: DEFAULT_PAGE_SIZE },
        signal
      );
      if (signal?.aborted || seq !== seqRef.current) return;
      setAnnouncements(result.content);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotalElements(result.totalElements);
    } catch (err) {
      if (signal?.aborted || seq !== seqRef.current) return;
      if (err instanceof ApiError && err.status === 401) {
        onAuthError();
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'Could not load announcements.');
    } finally {
      if (!signal?.aborted && seq === seqRef.current) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(page, controller.signal);
    return () => controller.abort();
  }, [token, page]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setNotice(null);

    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (!trimmedTitle || !trimmedBody) {
      setSubmitError('Title and message are required.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createAnnouncement(
        token,
        {
          title: trimmedTitle,
          body: trimmedBody,
          category,
        },
        idempotencyKeyRef.current
      );
      idempotencyKeyRef.current = generateIdempotencyKey();
      setTitle('');
      setBody('');
      setCategory('GENERAL');
      setNotice(`Announcement posted: ${created.title}`);
      void load(0);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError();
        return;
      }
      setSubmitError(err instanceof ApiError ? err.message : 'Could not post announcement.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {canPost && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Post announcement</h2>
          <p className="mt-1 text-sm text-slate-600">
            Share notices with residents and guards in your community. Emergency notices stay pinned
            at the top.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
              <div>
                <label htmlFor="ann-title" className="block text-sm font-medium text-slate-700">
                  Title
                </label>
                <input
                  id="ann-title"
                  type="text"
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Water tank maintenance"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                  required
                />
              </div>
              <div>
                <label htmlFor="ann-category" className="block text-sm font-medium text-slate-700">
                  Category
                </label>
                <select
                  id="ann-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                >
                  {ANNOUNCEMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {announcementCategoryLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ann-body" className="block text-sm font-medium text-slate-700">
                Message
              </label>
              <textarea
                id="ann-body"
                rows={3}
                maxLength={2000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write clear timing and instructions."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-100"
                required
              />
            </div>

            {submitError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {submitError}
              </p>
            )}
            {notice && (
              <p
                role="status"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
              >
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? 'Posting...' : 'Post announcement'}
            </button>
          </form>
        </section>
      )}

      <section className="space-y-3" aria-label="Community announcements">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Announcements</h2>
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
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
            Loading announcements...
          </p>
        ) : announcements.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
            {canPost
              ? 'No announcements posted yet. Use the form above to share your first notice.'
              : 'No announcements from your community office yet.'}
          </p>
        ) : (
          <ul className="space-y-3">
            {announcements.map((item) => {
              const isEmergency = item.category === 'EMERGENCY';
              return (
                <li
                  key={item.id}
                  className={`rounded-xl border p-4 shadow-sm ${
                    isEmergency ? 'border-rose-200 bg-rose-50/60' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 break-words">{item.title}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${announcementCategoryBadgeClass(item.category)}`}
                    >
                      {announcementCategoryLabel(item.category)}
                    </span>
                  </div>
                  <p className="mt-2 max-w-[65ch] whitespace-pre-wrap break-words text-sm text-slate-700">
                    {item.body}
                  </p>
                  <p className="mt-3 text-xs text-slate-500">
                    Posted by {item.postedByName} on{' '}
                    {new Date(item.createdAt).toLocaleString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        {!loading && totalPages > 1 && (
          <nav
            aria-label="Announcements pagination"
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
    </div>
  );
}
