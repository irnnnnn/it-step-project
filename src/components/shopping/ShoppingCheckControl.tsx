import { useEffect, useId, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { DOUBLE_TAP_MS, isAccidentalSecondTap, type TapPoint } from '@/src/lib/shoppingStockStatus';
import { cn } from '@/src/lib/utils';

// Shared by every line on the page: the accidental second tap lands on a different line.
let lastPointer: (TapPoint & { id: string }) | null = null;
let recentTap: TapPoint | null = null;
let recentTimer: ReturnType<typeof setTimeout> | undefined;
// Every press and key on the page: a double tap is two presses with nothing in between.
let interactions = 0;
let listening = 0;
const count = () => { interactions++; };

export function ShoppingCheckControl({ checked, compact, onToggle, name, children }: {
  checked: boolean;
  compact?: boolean;
  onToggle: () => void;
  name: string;
  children: ReactNode;
}) {
  const id = useId();
  useEffect(() => {
    if (!listening++) {
      document.addEventListener('pointerdown', count, { capture: true, passive: true });
      document.addEventListener('keydown', count, { capture: true, passive: true });
    }
    return () => {
      if (--listening) return;
      document.removeEventListener('pointerdown', count, { capture: true });
      document.removeEventListener('keydown', count, { capture: true });
    };
  }, []);
  const pointer = (event: { clientX: number; clientY: number }) => {
    // The capture listener has already counted this press.
    lastPointer = { id, x: event.clientX, y: event.clientY, sequence: interactions };
  };
  const toggle = () => {
    // Only a toggle that follows a pointer press on this same line is a tap; keyboard toggles are never blocked.
    const tap = lastPointer?.id === id ? lastPointer : null;
    lastPointer = null;
    if (tap && isAccidentalSecondTap(recentTap, tap)) return;
    recentTap = tap;
    clearTimeout(recentTimer);
    if (tap) recentTimer = setTimeout(() => { recentTap = null; }, DOUBLE_TAP_MS);
    onToggle();
  };
  const className = 'flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362]';
  if (compact) return (
    <label className={cn(className, 'min-h-12 py-1')} onPointerDown={pointer}>
      <input type="checkbox" checked={checked} onChange={toggle} aria-label={name}
        className="size-8 shrink-0 cursor-pointer rounded-md accent-[#568362] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#568362]"
      />
      {children}
    </label>
  );
  return (
    <button type="button" aria-pressed={checked} onClick={toggle} onPointerDown={pointer} className={cn(className, 'min-h-11 py-1')}>
      <span className={cn('inline-flex size-6 shrink-0 items-center justify-center rounded-lg border',
        checked ? 'step-check-pop border-[#568362] bg-[#568362] text-white dark:border-[#639470]'
          : 'border-[#C2D1C5] bg-[#FDFCFA] dark:border-[#3A4B3E] dark:bg-[#181F1A]')}>
        {checked && <Check className="size-3.5" aria-hidden="true" />}
      </span>
      {children}
    </button>
  );
}
