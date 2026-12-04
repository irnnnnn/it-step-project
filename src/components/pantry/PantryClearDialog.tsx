import { useState } from 'react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';

export function PantryClearDialog({ onClose, onCleared, restoreFocus }: {
  onClose: () => void;
  onCleared: () => void;
  restoreFocus: () => void;
}) {
  const { clearPantry } = useCart();
  const { t } = useSettings();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-w-md space-y-4 p-5 sm:p-6" onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreFocus();
      }}>
        <DialogTitle className="pr-12">{t('Очистити домашні запаси?', 'Clear your pantry?')}</DialogTitle>
        <DialogDescription>
          {t('Усі продукти та їхні кількості також буде видалено з розділу «Мої продукти».',
            'This also removes all ingredients and their quantities from My Pantry.')}
        </DialogDescription>
        {failed && <p role="alert" className="text-sm">{t('Не вдалося зберегти зміни. Спробуй ще раз.', 'Could not save the changes. Try again.')}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={pending}>
            {t('Скасувати', 'Cancel')}
          </Button>
          <Button type="button" size="sm" disabled={pending} onClick={async () => {
            setPending(true);
            try {
              if (await clearPantry()) onCleared();
              else setFailed(true);
            } finally {
              setPending(false);
            }
          }}>
            {t('Очистити запаси', 'Clear pantry')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
