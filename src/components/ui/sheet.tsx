import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useSettings } from '@/src/context/SettingsContext';
import { cn } from '@/src/lib/utils';

const Sheet = DialogPrimitive.Root;
const SheetTrigger = DialogPrimitive.Trigger;
const SheetClose = DialogPrimitive.Close;
const SheetPortal = DialogPrimitive.Portal;

const SheetOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'dialog-overlay-anim fixed inset-0 z-50 bg-[#222B24]/35 dark:bg-black/65 backdrop-blur-[2px] transition-opacity duration-200',
      className
    )}
    {...props}
  />
));
SheetOverlay.displayName = DialogPrimitive.Overlay.displayName;

interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  side?: 'right' | 'left';
}

const SheetContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  SheetContentProps
>(({ side = 'right', className, children, ...props }, ref) => {
  const { t } = useSettings();

  return (
    <SheetPortal>
      <SheetOverlay />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          'fixed z-50 flex flex-col gap-6 overflow-y-auto overscroll-contain bg-[#FDFCFA] dark:bg-[#181F1A] text-[#222B24] dark:text-[#F1F5F1] p-6 border-[#E3EAE4] dark:border-[#2A372D] transition-transform duration-200 ease-out focus:outline-none',
          side === 'right' &&
            'inset-y-0 right-0 h-full w-4/5 max-w-xs border-l',
          side === 'left' &&
            'inset-y-0 left-0 h-full w-4/5 max-w-xs border-r',
          className
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          aria-label={t('Закрити меню', 'Close menu')}
          className="absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#5C695F] dark:text-[#A9B8AC] transition-colors hover:bg-[#EDF4EE] dark:hover:bg-[#202A22] hover:text-[#222B24] dark:hover:text-[#F1F5F1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </SheetPortal>
  );
});
SheetContent.displayName = DialogPrimitive.Content.displayName;

const SheetHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex flex-col space-y-1.5 text-left', className)} {...props} />
);
SheetHeader.displayName = 'SheetHeader';

const SheetTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      'font-serif text-xl font-semibold text-[#222B24] dark:text-[#F1F5F1]',
      className
    )}
    {...props}
  />
));
SheetTitle.displayName = DialogPrimitive.Title.displayName;

const SheetDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-[#5C695F] dark:text-[#A9B8AC]', className)}
    {...props}
  />
));
SheetDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
};
