import {
  formatRemainingSeconds,
  visitorStatusBadgeClass,
  visitorStatusLabel,
  type VisitorDecision,
  type VisitorDto,
} from '../types';

interface VisitorCardProps {
  visitor: VisitorDto;
  nowMs: number;
  busy: boolean;
  onDecide: (visitorId: number, decision: VisitorDecision) => void;
  highlighted?: boolean;
}

export function VisitorRequestCard({
  visitor,
  nowMs,
  busy,
  onDecide,
  highlighted = false,
}: VisitorCardProps) {
  const isPending = visitor.status === 'PENDING';
  const isExpired = visitor.status === 'EXPIRED_NO_REPLY';

  return (
    <div
      className={`rounded-xl border p-4 shadow-sm ${
        highlighted
          ? 'border-amber-300 bg-amber-50'
          : isExpired
            ? 'border-rose-200 bg-rose-50'
            : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-base font-semibold text-slate-900">{visitor.visitorName}</p>
          <p className="mt-0.5 text-sm text-slate-700">
            {visitor.purpose} for Flat {visitor.flatLabel}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${visitorStatusBadgeClass(visitor.status)}`}
        >
          {visitorStatusLabel(visitor.status)}
        </span>
      </div>

      {isPending && (
        <div className="mt-3 space-y-3">
          <p className="text-xs font-medium text-amber-800">
            {formatRemainingSeconds(visitor.expiresAt, nowMs)}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:w-auto">
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide(visitor.id, 'APPROVE')}
              className="min-h-[44px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Approve'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide(visitor.id, 'REJECT')}
              className="min-h-[44px] rounded-lg border border-red-300 bg-white px-5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {isExpired && (
        <p className="mt-2 text-sm text-rose-800">
          This request expired with no reply. Call the gate if the visitor should still enter.
        </p>
      )}
    </div>
  );
}
