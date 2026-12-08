import { useSyncExternalStore } from 'react';
import { Cloud, CloudOff } from 'lucide-react';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import type { SyncStatus as Status } from '@/src/lib/firebase/cloudSync';

const labels: Record<Status, [string, string]> = {
  saved: ['Усі зміни збережено', 'All changes saved'],
  syncing: ['Синхронізація…', 'Syncing…'],
  offline: ['Немає з’єднання', 'No connection'],
  pending: ['Очікує синхронізації', 'Waiting to sync'],
  error: ['Не вдалося зберегти зміни', 'Could not save changes'],
  conflict: ['Потрібно вирішити конфлікт', 'A conflict needs your attention'],
};
const emptySubscription = () => () => {};
const unavailable = () => 'error' as const;

export function useSyncStatus() {
  const { cloud } = useUserDataScope();
  return useSyncExternalStore(cloud?.subscribe ?? emptySubscription, cloud?.getStatus ?? unavailable);
}

export function SyncIndicator() {
  const status = useSyncStatus();
  const { t } = useSettings();
  const Icon = status === 'offline' ? CloudOff : Cloud;
  return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
    <Icon className="size-4 shrink-0" aria-hidden="true" />
    {t(...labels[status])}
  </p>;
}

export function GuestImportNotice({ open }: { open: () => void }) {
  const { cloud } = useUserDataScope();
  const { t } = useSettings();
  useSyncExternalStore(cloud?.subscribe ?? emptySubscription, () => cloud?.isGuestImportDismissed() ?? true);
  if (!cloud?.getImportPrompt().guest || cloud.isGuestImportDismissed()) return null;

  return <aside className="border-b border-border bg-secondary text-secondary-foreground">
    <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm sm:px-6">
      <span>{t('У цьому браузері є гостьові дані.', 'This browser has saved guest data.')}</span>
      <button type="button" className="min-h-9 font-semibold underline underline-offset-4" onClick={open}>
        {t('Переглянути перед перенесенням', 'Review before importing')}
      </button>
      <button type="button" className="min-h-9 text-muted-foreground underline-offset-4 hover:underline"
        onClick={() => cloud.dismissGuestImport()}>{t('Продовжити без перенесення', 'Continue without importing')}</button>
    </div>
  </aside>;
}
