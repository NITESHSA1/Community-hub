import { useEffect, useRef, useState } from 'react';
import {
  ApiError,
  fetchUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api';
import {
  formatRelativeTime,
  notificationTypeLabel,
  type NotificationDto,
  type NotificationEventEnvelope,
} from '../types';

interface NotificationBellProps {
  token: string;
  onAuthError: () => void;
  incomingEvent?: NotificationEventEnvelope | null;
  reconnectSeq?: number;
}

export function NotificationBell({
  token,
  onAuthError,
  incomingEvent = null,
  reconnectSeq = 0,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastEventIdRef = useRef<string | null>(null);

  async function refreshCount(signal?: AbortSignal) {
    try {
      const res = await fetchUnreadNotificationCount(token, signal);
      if (signal?.aborted) return;
      setUnreadCount(res.unreadCount);
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof ApiError && err.status === 401) {
        onAuthError();
      }
    }
  }

  async function loadNotifications(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      const res = await listNotifications(token, { page: 0, size: 20 }, signal);
      if (signal?.aborted) return;
      setItems(res.content);
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof ApiError && err.status === 401) {
        onAuthError();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not load notifications.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refreshCount(controller.signal);
    const onFocus = () => {
      void refreshCount();
      if (open) {
        void loadNotifications();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => {
      controller.abort();
      window.removeEventListener('focus', onFocus);
    };
  }, [token, reconnectSeq]);

  useEffect(() => {
    if (!incomingEvent || incomingEvent.eventId === lastEventIdRef.current) {
      return;
    }
    lastEventIdRef.current = incomingEvent.eventId;
    setUnreadCount(incomingEvent.unreadCount);
    setItems((prev) => {
      if (prev.some((n) => n.id === incomingEvent.notification.id)) {
        return prev;
      }
      return [incomingEvent.notification, ...prev].slice(0, 20);
    });
  }, [incomingEvent]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void loadNotifications(controller.signal);
    void refreshCount(controller.signal);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      controller.abort();
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, token]);

  async function handleMarkRead(notification: NotificationDto) {
    if (notification.read) return;
    setError(null);
    setBusyId(notification.id);
    try {
      const updated = await markNotificationRead(token, notification.id);
      setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not mark notification as read.');
      void refreshCount();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    setError(null);
    setMarkingAll(true);
    try {
      const res = await markAllNotificationsRead(token);
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => (item.read ? item : { ...item, read: true, readAt: item.readAt ?? nowIso }))
      );
      setUnreadCount(res.unreadCount);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthError();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Could not mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  }

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);
  const ariaLabel = unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications';

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
      >
        <svg
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 inline-flex min-h-[20px] min-w-[20px] items-center justify-center rounded-full bg-teal-700 px-1 text-[11px] font-semibold leading-none text-white">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className="fixed inset-x-3 top-20 z-30 max-h-[75vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Notifications</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="min-h-[36px] rounded-md px-2 text-xs font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-60"
              >
                {markingAll ? 'Updating...' : 'Mark all read'}
              </button>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          {loading ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">Loading notifications...</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">
              You are all caught up. New complaints, updates, and visitors appear here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((item) => {
                const isReminder = item.type === 'COMPLAINT_OVERDUE_REMINDER';
                return (
                  <li
                    key={item.id}
                    className={`px-4 py-3 ${
                      !item.read
                        ? isReminder
                          ? 'bg-amber-50/70'
                          : 'bg-teal-50/60'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {!item.read && (
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                isReminder ? 'bg-amber-600' : 'bg-teal-700'
                              }`}
                              aria-label="Unread"
                            />
                          )}
                          <span className="text-xs font-medium text-slate-600">
                            {notificationTypeLabel(item.type)}
                          </span>
                          <span className="text-xs text-slate-400">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-slate-900 break-words">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 break-words">{item.message}</p>
                      </div>
                    </div>
                    {!item.read && (
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleMarkRead(item)}
                          className="min-h-[36px] rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          {busyId === item.id ? 'Saving...' : 'Mark read'}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
