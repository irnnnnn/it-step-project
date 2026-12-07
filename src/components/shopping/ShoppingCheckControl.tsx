import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export function ShoppingCheckControl({ checked, compact, onToggle, name, children }: {
  checked: boolean;
  compact?: boolean;
  onToggle: () => void;
  name: string;
  children: ReactNode;
}) {
  const className = 'flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]';
  if (compact) return (
    <label className={cn(className, 'min-h-12 py-1')}>
      <input type="checkbox" checked={checked} onChange={onToggle} aria-label={name}
        className="size-8 shrink-0 cursor-pointer rounded-md accent-[#568362] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#568362]"
      />
      {children}
    </label>
  );
  return (
    <button type="button" aria-pressed={checked} onClick={onToggle} className={className}>
      <span className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-lg border',
        checked ? 'step-check-pop border-[#568362] bg-[#568362] text-white dark:border-[#639470]'
          : 'border-[#C2D1C5] bg-[#FDFCFA] dark:border-[#3A4B3E] dark:bg-[#181F1A]')}>
        {checked && <Check className="size-3.5" aria-hidden="true" />}
      </span>
      {children}
    </button>
  );
}
