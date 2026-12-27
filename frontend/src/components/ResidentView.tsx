import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  DEFAULT_PAGE_SIZE,
  createComplaint,
  generateIdempotencyKey,
  listComplaints,
} from '../api';
import {
  COMPLAINT_URGENCIES,
  RESIDENT_COMPLAINT_CATEGORIES,
  urgencyBadgeClass,
  type ComplaintCategory,
  type ComplaintDto,
  type ComplaintUrgency,
  type UserSummary,
} from '../types';

interface ResidentViewProps {
  token: string;
  user: UserSummary;
  onLogout: () => void;
}

export function ResidentView({ token, user, onLogout }: ResidentViewProps) {
  const [complaints, setComplaints] = useState<ComplaintDto[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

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

  useEffect(() => {
    setSelectedFlatId((prev) =>
      prev !== undefined && user.flatIds.includes(prev) ? prev : user.flatIds[0]
    );
  }, [user.flatIds]);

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
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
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
      </main>
    </div>
  );
}
