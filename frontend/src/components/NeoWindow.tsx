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
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}

export function NeoWindow({
  title,
  accent = 'turquoise',
  rightSlot,
  children,
  className = '',
  ariaLabel,
}: NeoWindowProps) {
  return (
    <section
      aria-label={ariaLabel}
      className={`border-[3px] border-black bg-white shadow-[6px_6px_0_#000] rounded-[2px] ${className}`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-black px-3 py-2 ${BAR_BG[accent]}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-black tracking-wide text-black">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          {rightSlot}
          <span className="hidden items-center gap-1 sm:flex" aria-hidden="true">
            <span className="h-3 w-3 border-2 border-black bg-white" />
            <span className="h-3 w-3 border-2 border-black bg-white" />
            <span className="h-3 w-3 border-2 border-black bg-black" />
          </span>
        </div>
      </div>
      <div>{children}</div>
    </section>
  );
}
