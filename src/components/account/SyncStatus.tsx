import { useState, useSyncExternalStore } from 'react';
import { CircleAlert, Cloud, CloudOff } from 'lucide-react';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import type { QueueSummary, SyncStatus as Status } from '@/src/lib/firebase/cloudSync';
import { syncHealth } from '@/src/lib/firebase/syncIssues';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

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
const noFailures = () => '';
const emptyFailures: QueueSummary = { failures: [], pending: 0, attempts: 0 };

export function useSyncStatus() {
  const { cloud } = useUserDataScope();
  return useSyncExternalStore(cloud?.subscribe ?? emptySubscription, cloud?.getStatus ?? unavailable);
}

export function useSyncFailures(): QueueSummary {
  const { cloud } = useUserDataScope();
  const snapshot = useSyncExternalStore(cloud?.subscribeFailures ?? emptySubscription, cloud?.getFailures ?? noFailures);
  return snapshot ? JSON.parse(snapshot) : emptyFailures;
}

/** One state for the whole account: saved, saving, offline, needs attention, conflict or re-login. */
export function useSyncHealth() {
  const status = useSyncStatus();
  const summary = useSyncFailures();
  return { health: syncHealth({ status, connection: summary.connection, failures: summary.failures }), status, summary };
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

export function SyncAttentionNotice({ onOpen, showOffline = false, className }: {
  onOpen: () => void;
  showOffline?: boolean;
  className?: string;
}) {
  const { cloud } = useUserDataScope();
  const status = useSyncStatus();
  const { connection, failures } = useSyncFailures();
  const { t } = useSettings();
  if (!cloud && !showOffline) return null;

  const reauth = syncHealth({ status, connection, failures }) === 'reauth';
  const issue = reauth ? 'reauth' : status === 'conflict' || failures.some(({ status }) => status === 'conflict') ? 'conflict'
    : status === 'review' || failures.some(({ status }) => status === 'review') ? 'review'
    : status === 'error' || failures.length > 0 || (connection && connection !== 'unavailable') ? 'error'
    : showOffline && status === 'offline' ? 'offline' : null;
  if (!issue) return null;

  const offline = issue === 'offline';
  const Icon = offline ? CloudOff : CircleAlert;
  const message = !cloud ? t('Хмарне збереження недоступне. Спробуй оновити сторінку.',
    'Cloud storage is unavailable. Try reloading this page.') : issue === 'reauth'
    ? t('Потрібно увійти знову. Незбережені зміни залишаються на цьому пристрої.',
      'You need to sign in again. Unsaved changes stay on this device.') : issue === 'error'
    ? t('Не вдалося зберегти зміни. Перевір стан синхронізації та повтори спробу.',
      'Could not save changes. Check sync status and try again.')
    : t(...labels[issue]);
  return <aside className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-border bg-secondary px-3.5 py-2 text-sm text-secondary-foreground', className)}>
    <div role={offline ? 'status' : 'alert'} className="flex min-w-0 flex-1 basis-56 items-start gap-2 py-1">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{message}</span>
    </div>
    <Button variant="ghost" type="button" size="sm" className="min-h-11 max-w-full whitespace-normal text-left text-primary"
      onClick={onOpen}>{t('Відкрити стан збереження', 'Open sync status')}</Button>
  </aside>;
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
