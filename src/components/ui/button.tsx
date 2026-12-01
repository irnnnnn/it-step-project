import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/src/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl text-sm font-semibold transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:focus-visible:ring-[#74A681] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FDFCFA] dark:focus-visible:ring-offset-[#111612] disabled:pointer-events-none disabled:opacity-50 cursor-pointer active:scale-[0.98]',
  {
    variants: {
      variant: {
        default:
          'bg-[#568362] text-white hover:bg-[#487253] dark:bg-[#639470] dark:hover:bg-[#74A681] hover:-translate-y-0.5 active:translate-y-0',
        secondary:
          'bg-[#EDF4EE] text-[#222B24] hover:bg-[#E0ECE2] dark:bg-[#202A22] dark:text-[#F1F5F1] dark:hover:bg-[#29362C] hover:-translate-y-0.5 active:translate-y-0',
        outline:
          'border border-[#D2DDD4] dark:border-[#2A372D] bg-transparent text-[#222B24] dark:text-[#F1F5F1] hover:bg-[#EDF4EE]/70 dark:hover:bg-[#202A22]',
        ghost:
          'text-[#222B24] dark:text-[#F1F5F1] hover:text-[#568362] dark:hover:text-[#82B38E] px-2',
      },
      size: {
        default: 'h-11 px-6 py-2.5 text-[15px]',
        sm: 'h-10 px-4 py-2 text-sm',
        lg: 'h-12 px-7 py-3 text-[15px]',
        xl: 'h-15 px-10 py-4 text-[17px] sm:h-16 sm:px-12 sm:text-lg rounded-2xl',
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
