import { cn } from '@/src/lib/utils';
import type { SupermarketId } from '@/src/types/supermarket';

interface SupermarketLogoProps {
  id: SupermarketId;
}

export function SupermarketLogo({ id }: SupermarketLogoProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-12 w-24 shrink-0 items-center justify-center rounded-lg p-2',
        id === 'metro' ? 'bg-[#002D72]' : 'border border-[#E3EAE4] bg-white'
      )}
    >
      <img
        src={`/src/assets/images/stores/${id}.png`}
        alt=""
        className="h-full w-full object-contain"
        decoding="async"
      />
    </span>
  );
}
