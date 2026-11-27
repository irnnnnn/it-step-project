import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { cn } from '@/src/lib/utils';

interface FoodImageProps {
  src: string;
  alt: string;
  className?: string;
  aspectClassName?: string;
}

export function FoodImage({
  src,
  alt,
  className,
  aspectClassName = 'aspect-[4/3]',
}: FoodImageProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex flex-col items-center justify-center gap-3 rounded-2xl bg-[#EDF4EE] p-6 text-center text-[#5C695F]',
          aspectClassName,
          className
        )}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FDFCFA] text-[#568362]">
          <UtensilsCrossed className="h-6 w-6" aria-hidden="true" />
        </div>
        <span className="max-w-[22ch] text-sm font-medium leading-snug text-[#222B24]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl bg-[#EDF4EE]',
        aspectClassName,
        className
      )}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
        className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.025]"
      />
    </div>
  );
}
