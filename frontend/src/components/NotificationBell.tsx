import { useEffect, useRef, useState } from 'react';
import {
  ApiError,
  fetchUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api';
import {
  formatDisplayText,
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
        prev.map((item) =>
          item.read ? item : { ...item, read: true, readAt: item.readAt ?? nowIso }
        )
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
        className="neo-btn relative min-w-[2.75rem] bg-white px-2.5"
      >
        <svg
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-2 -top-2 inline-flex min-h-[1.375rem] min-w-[1.375rem] items-center justify-center border-[0.125rem] border-black bg-[#FF6B6B] px-1 text-[0.6875rem] font-black leading-none text-black">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className="fixed inset-x-3 top-20 z-30 max-h-[75vh] overflow-y-auto rounded-[0.125rem] border-[0.1875rem] border-black bg-white shadow-[0.375rem_0.375rem_0_#000] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-3 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b-[0.1875rem] border-black bg-[#FFE500] px-4 py-2.5">
            <h2 className="text-sm font-black text-black">Notifications</h2>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="neo-btn min-h-[2.25rem] bg-white px-2.5 text-xs shadow-[0.125rem_0.125rem_0_#000]"
              >
                {markingAll ? 'Updating...' : 'Mark all read'}
              </button>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="border-b-[0.125rem] border-black bg-[#FF6B6B] px-4 py-2 text-xs font-bold text-black"
            >
              {error}
            </div>
          )}

          {loading ? (
            <p className="px-4 py-6 text-center text-sm font-bold text-black">
              Loading notifications...
            </p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm font-medium text-black">
              You are all caught up. New complaints, updates, and visitors appear here.
            </p>
          ) : (
            <ul className="divide-y-2 divide-black">
              {items.map((item) => {
                const isReminder = item.type === 'COMPLAINT_OVERDUE_REMINDER';
                const rowBg = !item.read
                  ? isReminder
                    ? 'bg-[#FFE500]/50'
                    : 'bg-[#22D3C5]/30'
                  : 'bg-white';
                return (
                  <li key={item.id} className={`px-4 py-3 ${rowBg}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!item.read && (
                            <span
                              className={`h-2.5 w-2.5 shrink-0 border-2 border-black ${
                                isReminder ? 'bg-[#FF6B6B]' : 'bg-[#FFE500]'
                              }`}
                              aria-label="Unread"
                            />
                          )}
                          <span className="text-xs font-black text-black">
                            {notificationTypeLabel(item.type)}
                          </span>
                          <span className="text-xs font-semibold text-black/70">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1 break-words text-sm font-extrabold text-black">
                          {formatDisplayText(item.title)}
                        </p>
                        <p className="mt-0.5 break-words text-xs font-medium text-black">
                          {formatDisplayText(item.message)}
                        </p>
                      </div>
                    </div>
                    {!item.read && (
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleMarkRead(item)}
                          className="neo-btn min-h-[2.75rem] bg-white px-3 text-xs shadow-[0.125rem_0.125rem_0_#000]"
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
