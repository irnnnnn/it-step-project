import { useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { cn } from '@/src/lib/utils';

interface FoodImageProps {
  src: string;
  alt: string;
  className?: string;
  aspectClassName?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'auto';
  srcSet?: string;
  sizes?: string;
}

export function FoodImage({
  src,
  alt,
  className,
  aspectClassName = 'aspect-[4/3]',
  loading = 'lazy',
  fetchPriority,
  srcSet,
  sizes,
}: FoodImageProps) {
  const [failedResponsiveSrc, setFailedResponsiveSrc] = useState<string>();
  const [failedSrc, setFailedSrc] = useState<string>();
  const responsiveSrc = failedResponsiveSrc !== src ? srcSet : undefined;

  if (!src || failedSrc === src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex flex-col items-center justify-center gap-3 rounded-2xl bg-[#EDF4EE] dark:bg-[#202A22] p-6 text-center text-[#5C695F] dark:text-[#A9B8AC]',
          aspectClassName,
          className
        )}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FDFCFA] dark:bg-[#181F1A] text-[#568362] dark:text-[#82B38E]">
          <UtensilsCrossed className="h-6 w-6" aria-hidden="true" />
        </div>
        <span className="max-w-[22ch] text-sm font-medium leading-snug text-[#222B24] dark:text-[#F1F5F1]">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl bg-[#EDF4EE] dark:bg-[#202A22]',
        aspectClassName,
        className
      )}
    >
      <img
        src={src}
        srcSet={responsiveSrc}
        sizes={sizes}
        fetchPriority={fetchPriority}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={loading}
        decoding="async"
        onError={() => responsiveSrc ? setFailedResponsiveSrc(src) : setFailedSrc(src)}
        className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.025]"
      />
    </div>
  );
}
