import {
  formatRemainingSeconds,
  visitorStatusLabel,
  type VisitorDecision,
  type VisitorDto,
  type VisitorStatus,
} from '../types';

interface VisitorCardProps {
  visitor: VisitorDto;
  nowMs: number;
  busy: boolean;
  onDecide: (visitorId: number, decision: VisitorDecision) => void;
  highlighted?: boolean;
}

function neoVisitorBadgeClass(status: VisitorStatus): string {
  switch (status) {
    case 'PENDING':
      return 'bg-[#FFE500]';
    case 'APPROVED':
      return 'bg-[#22D3C5]';
    case 'REJECTED':
      return 'bg-[#FF6B6B]';
    case 'EXPIRED_NO_REPLY':
      return 'bg-[#FF6B6B]';
  }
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
      className={`p-4 sm:p-5 ${
        highlighted
          ? 'border-[0.1875rem] border-black bg-[#FFE500] shadow-[0.375rem_0.375rem_0_#000]'
          : isExpired
            ? 'bg-[#FF6B6B]/25'
            : 'bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-lg font-black leading-snug text-black break-words">
            {visitor.visitorName}
          </p>
          <p className="mt-0.5 text-sm font-bold text-black">
            {visitor.purpose} for Flat {visitor.flatLabel}
          </p>
        </div>
        <span className={`neo-tag ${neoVisitorBadgeClass(visitor.status)}`}>
          {visitorStatusLabel(visitor.status)}
        </span>
      </div>

      {isPending && (
        <div className="mt-3 space-y-3">
          <p className="inline-block border-2 border-black bg-white px-2 py-0.5 text-xs font-black text-black">
            {formatRemainingSeconds(visitor.expiresAt, nowMs)}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:flex sm:w-auto">
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide(visitor.id, 'APPROVE')}
              className="neo-btn bg-[#22D3C5] px-5 text-sm"
            >
              {busy ? 'Saving...' : 'Approve'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide(visitor.id, 'REJECT')}
              className="neo-btn bg-[#FF6B6B] px-5 text-sm"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {isExpired && (
        <p className="mt-2 max-w-[65ch] border-[0.125rem] border-black bg-white px-3 py-2 text-sm font-bold text-black">
          This request expired with no reply. Call the gate if the visitor should still enter.
        </p>
      )}
    </div>
  );
}
