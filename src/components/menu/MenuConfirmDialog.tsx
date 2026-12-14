import { useState, type ReactNode } from 'react';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

export interface MenuConfirmAction {
  label: string;
  variant?: 'default' | 'outline' | 'secondary';
  onConfirm: () => boolean | Promise<boolean>;
}

/** A compact confirmation for menu changes that remove or overwrite planned dishes. */
export function MenuConfirmDialog({ title, description, children, actions, onClose }: {
  title: string;
  description: string;
  children?: ReactNode;
  actions: readonly MenuConfirmAction[];
  onClose: () => void;
}) {
  const { t } = useSettings();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function run(action: MenuConfirmAction) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (await action.onConfirm()) onClose();
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-w-md">
        <div className="space-y-4 overflow-y-auto p-5 sm:p-6">
          <div className="space-y-1.5 pr-10">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </div>
          {children}
          {failed && <p role="alert" className="text-sm text-destructive">
            {t('Меню змінилося або зміну не збережено. Перевірте тиждень і спробуйте ще раз.', 'The menu changed or the change was not saved. Review the week and try again.')}
          </p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-[#E3EAE4] pt-4 dark:border-[#2A372D]">
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={onClose}>{t('Скасувати', 'Cancel')}</Button>
            {actions.map((action) => <Button key={action.label} type="button" size="sm" variant={action.variant ?? 'default'}
              disabled={busy} onClick={() => void run(action)}>{action.label}</Button>)}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
