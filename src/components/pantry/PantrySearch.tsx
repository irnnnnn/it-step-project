import { Search } from 'lucide-react';
import type { Ref } from 'react';

export function PantrySearch({ value, onChange, label, inputRef }: {
  value: string;
  onChange: (query: string) => void;
  label: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <div className="relative min-w-0">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5C695F] dark:text-[#A9B8AC]" />
      <input ref={inputRef} type="search" value={value} onChange={(event) => onChange(event.target.value)}
        placeholder={label} aria-label={label}
        className="h-11 w-full rounded-xl border border-[#E3EAE4] bg-[#FDFCFA] pl-10 pr-3 text-base sm:text-sm placeholder:text-[#5C695F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#181F1A] dark:placeholder:text-[#A9B8AC]" />
    </div>
  );
}
