import { useState, useSyncExternalStore } from 'react';
import { Cloud, CloudOff } from 'lucide-react';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import type { SyncStatus as Status } from '@/src/lib/firebase/cloudSync';

const labels: Record<Status, [string, string]> = {
  saved: ['Усі зміни збережено', 'All changes saved'],
  syncing: ['Синхронізація…', 'Syncing…'],
  offline: ['Очікуємо підключення до інтернету', 'Waiting for an internet connection'],
  pending: ['Є незбережені зміни', 'Unsaved changes'],
  error: ['Не вдалося зберегти зміни', 'Could not save changes'],
  review: ['Потрібно повторно підтвердити дію із запасами', 'Inventory action needs confirmation again'],
  conflict: ['Потрібно вирішити конфлікт', 'A conflict needs your attention'],
};
const emptySubscription = () => () => {};
const unavailable = () => 'error' as const;
const hideNotice = () => false;

export function useSyncStatus() {
  const { cloud } = useUserDataScope();
  return useSyncExternalStore(cloud?.subscribe ?? emptySubscription, cloud?.getStatus ?? unavailable);
}

export function SyncIndicator() {
  const status = useSyncStatus();
  const { t } = useSettings();
  const Icon = status === 'offline' ? CloudOff : Cloud;
  return <p role="status" className="flex items-start gap-2 text-sm text-[var(--text-secondary)] [overflow-wrap:anywhere]">
    <Icon className="size-4 shrink-0" aria-hidden="true" />
    <span className="min-w-0">{t(...labels[status])}</span>
  </p>;
}

export function GuestImportNotice({ open }: { open: () => void }) {
  const { cloud } = useUserDataScope();
  const { t } = useSettings();
  const show = useSyncExternalStore(cloud?.subscribe ?? emptySubscription, cloud?.getGuestNotice ?? hideNotice);
  const [dismissError, setDismissError] = useState(false);
  if (!cloud || !show) return null;

  return <aside className="border-b border-border bg-secondary text-secondary-foreground">
    <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm sm:px-6">
      <span>{t('У цьому браузері є гостьові дані.', 'This browser has saved guest data.')}</span>
      <button type="button" className="min-h-9 font-semibold underline underline-offset-4" onClick={open}>
        {t('Переглянути перед перенесенням', 'Review before importing')}
      </button>
      <button type="button" className="min-h-9 text-muted-foreground underline-offset-4 hover:underline"
        onClick={() => { setDismissError(false); void cloud.dismissGuestImport().catch(() => setDismissError(true)); }}>{t('Продовжити без перенесення', 'Continue without importing')}</button>
      {dismissError && <p role="status">{t('Не вдалося зберегти вибір у локальному сховищі браузера.', 'Could not save your choice in the browser’s local storage.')}</p>}
    </div>
  </aside>;
}
