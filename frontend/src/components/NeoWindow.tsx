import type { ReactNode } from 'react';

export type NeoAccent = 'yellow' | 'turquoise' | 'purple' | 'coral' | 'white';

const BAR_BG: Record<NeoAccent, string> = {
  yellow: 'bg-[#FFE500]',
  turquoise: 'bg-[#22D3C5]',
  purple: 'bg-[#B08CFF]',
  coral: 'bg-[#FF6B6B]',
  white: 'bg-white',
};

interface NeoWindowProps {
  title: string;
  accent?: NeoAccent;
  meta?: string;
  heading?: boolean;
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

export function NeoWindow({
  title,
  accent = 'turquoise',
  meta,
  heading = false,
  rightSlot,
  children,
  className = '',
  ariaLabel,
}: NeoWindowProps) {
  return (
    <section
      aria-label={ariaLabel}
      className={`min-w-0 rounded-[0.125rem] border-[0.1875rem] border-black bg-white shadow-[0.375rem_0.375rem_0_#000] ${className}`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b-[0.1875rem] border-black px-3.5 py-2 ${BAR_BG[accent]}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          {heading ? (
            <h2 className="truncate text-sm font-black tracking-tight text-black">{title}</h2>
          ) : (
            <span className="truncate text-xs font-black tracking-wide text-black">{title}</span>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {meta && (
            <span className="text-xs font-black text-black tabular-nums">{meta}</span>
          )}
          {rightSlot}
          <span className="hidden items-center gap-1 sm:flex" aria-hidden="true">
            <span className="h-3 w-3 border-[0.125rem] border-black bg-white" />
            <span className="h-3 w-3 border-[0.125rem] border-black bg-white" />
            <span className="h-3 w-3 border-[0.125rem] border-black bg-black" />
          </span>
        </div>
      </div>
      <div>{children}</div>
    </section>
  );
}
