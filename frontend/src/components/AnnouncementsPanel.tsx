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
  announcementCategoryLabel,
  type AnnouncementCategory,
  type AnnouncementDto,
} from '../types';
import { NeoWindow } from './NeoWindow';

interface AnnouncementsPanelProps {
  token: string;
  canPost: boolean;
  onAuthError: () => void;
}

function neoAnnouncementBadgeClass(category: AnnouncementCategory): string {
  switch (category) {
    case 'EMERGENCY':
      return 'bg-[#FF6B6B]';
    case 'MAINTENANCE':
      return 'bg-[#FFE500]';
    case 'MEETING':
      return 'bg-[#B08CFF]';
    case 'GENERAL':
      return 'bg-[#22D3C5]';
  }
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
        <NeoWindow title="post-announcement" accent="yellow">
          <div className="p-4 sm:p-5">
            <h2 className="text-xl font-black tracking-tight text-black">Post announcement</h2>
            <p className="mt-1 text-sm font-medium text-black/80">
              Share notices with residents and guards. Emergency notices stay pinned at the top.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
                <div>
                  <label htmlFor="ann-title" className="block text-sm font-extrabold text-black">
                    Title
                  </label>
                  <input
                    id="ann-title"
                    type="text"
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Water tank maintenance"
                    className="neo-input mt-1 w-full px-3 text-base"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="ann-category" className="block text-sm font-extrabold text-black">
                    Category
                  </label>
                  <select
                    id="ann-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                    className="neo-input mt-1 w-full px-3 text-base"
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
                <label htmlFor="ann-body" className="block text-sm font-extrabold text-black">
                  Message
                </label>
                <textarea
                  id="ann-body"
                  rows={3}
                  maxLength={2000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write clear timing and instructions."
                  className="neo-input mt-1 w-full px-3 py-2.5 text-base"
                  required
                />
              </div>

              {submitError && (
                <p
                  role="alert"
                  className="border-[2.5px] border-black bg-[#FF6B6B] px-3 py-2 text-sm font-bold text-black"
                >
                  {submitError}
                </p>
              )}
              {notice && (
                <p
                  role="status"
                  className="border-[2.5px] border-black bg-[#22D3C5] px-3 py-2 text-sm font-black text-black"
                >
                  {notice}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="neo-btn bg-[#FFE500] px-5 text-sm"
              >
                {submitting ? 'Posting...' : 'Post announcement'}
              </button>
            </form>
          </div>
        </NeoWindow>
      )}

      {loadError && (
        <div
          role="alert"
          className="border-[3px] border-black bg-[#FF6B6B] px-4 py-2.5 text-sm font-bold text-black shadow-[4px_4px_0_#000]"
        >
          {loadError}
        </div>
      )}

      <NeoWindow
        title={loading ? 'announcements' : `announcements (${totalElements} total)`}
        accent="coral"
        ariaLabel="Community announcements"
      >
        <div className="flex items-center justify-between border-b-2 border-black bg-[#E9E6DC] px-4 py-2">
          <h2 className="text-sm font-black text-black">Announcements</h2>
          {totalElements > 0 && (
            <span className="text-xs font-black text-black tabular-nums">{totalElements} total</span>
          )}
        </div>

        {loading ? (
          <p className="p-5 text-sm font-bold text-black">Loading announcements...</p>
        ) : announcements.length === 0 ? (
          <p className="p-6 text-center text-sm font-bold text-black">
            {canPost
              ? 'No announcements posted yet. Use the form above to share your first notice.'
              : 'No announcements from your community office yet.'}
          </p>
        ) : (
          <ul className="divide-y-[3px] divide-black">
            {announcements.map((item) => {
              const isEmergency = item.category === 'EMERGENCY';
              return (
                <li
                  key={item.id}
                  className={`p-4 sm:p-5 ${isEmergency ? 'bg-[#FF6B6B]/20' : 'bg-white'}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-base font-black text-black break-words">{item.title}</h3>
                    <span className={`neo-tag ${neoAnnouncementBadgeClass(item.category)}`}>
                      {announcementCategoryLabel(item.category)}
                    </span>
                  </div>
                  <p className="mt-2 max-w-[65ch] whitespace-pre-wrap break-words text-sm font-medium text-black">
                    {item.body}
                  </p>
                  <p className="mt-3 text-xs font-bold text-black/75">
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
      </NeoWindow>

      {!loading && totalPages > 1 && (
        <nav
          aria-label="Announcements pagination"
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
    </div>
  );
}
