import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { usePlanner } from '@/src/context/PlannerContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { PlannerState } from '@/src/lib/plannerStorage';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/src/components/ui/dialog';

export function RestartPlannerButton({ onReset }: { onReset: (saved: Promise<PlannerState>) => void }) {
  const { t } = useSettings();
  const { resetPlanner } = usePlanner();
  const { resetShoppingSetup } = useCart();
  const [open, setOpen] = useState(false);
  const [resetPantry, setResetPantry] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(next) => {
      setOpen(next);
      if (next) setResetPantry(false);
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <RotateCcw className="size-4" aria-hidden="true" />
          {t('Почати планування заново', 'Restart planner')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <div className="space-y-4 overflow-y-auto p-5 sm:p-6">
          <div className="space-y-2 pr-10">
            <DialogTitle>{t('Почати планування заново?', 'Restart the planner?')}</DialogTitle>
            <DialogDescription>{t(
              'Це скине відповіді планувальника й вибір магазину та очистить меню і список покупок.',
              'This resets your planner answers and store selection, and clears your menu and shopping list.',
            )}</DialogDescription>
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" checked={resetPantry} onChange={(event) => setResetPantry(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[#568362]" />
            {t('Також скинути домашні запаси до початкових', 'Also restore the default pantry')}
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="outline" size="sm">{t('Скасувати', 'Cancel')}</Button></DialogClose>
            <Button type="button" size="sm" onClick={() => {
              const saved = resetPlanner();
              resetShoppingSetup(resetPantry);
              setOpen(false);
              onReset(saved);
            }}>{t('Скинути планування', 'Reset planner')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
