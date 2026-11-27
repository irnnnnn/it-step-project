import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl text-sm font-semibold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCFA] disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
  {
    variants: {
      variant: {
        default:
          'bg-[#568362] text-white hover:bg-[#487253] hover:-translate-y-0.5 active:translate-y-0',
        secondary:
          'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2] hover:-translate-y-0.5 active:translate-y-0',
        outline:
          'border border-[#D2DDD4] bg-transparent text-[#222B24] hover:bg-[#EDF4EE]/70',
        ghost:
          'text-[#222B24] hover:text-[#568362] px-2',
      },
      size: {
        default: 'h-11 px-6 py-2.5 text-[15px]',
        sm: 'h-10 px-4 py-2 text-sm',
        lg: 'h-12 px-7 py-3 text-[15px]',
        xl: 'h-14 px-9 py-3.5 text-base sm:h-15 sm:px-10 sm:text-[17px] rounded-2xl',
        icon: 'h-11 w-11 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { buttonVariants };
