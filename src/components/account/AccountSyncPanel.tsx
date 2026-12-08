import { useState, useSyncExternalStore } from 'react';
import { Button } from '@/src/components/ui/button';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import { SyncIndicator, useSyncStatus } from './SyncStatus';
import type { ImportReview, ImportSource } from '@/src/lib/firebase/cloudSync';
import { SyncConflictDetails } from './SyncConflictDetails';
import type { SyncRecord, SyncRecordConflict } from '@/src/lib/firebase/syncRecords';

const groupLabel: Partial<Record<SyncRecord['collection'], [string, string]>> = {
  pantry: ['Запаси', 'Pantry'],
  favorites: ['Обране', 'Favorites'],
  collections: ['Добірки', 'Collections'],
  collectionRecipes: ['Страви в добірках', 'Collection recipes'],
  recipeNotes: ['Нотатки', 'Notes'],
  settings: ['Мова та оформлення', 'Language and appearance'],
  menuEntries: ['Страви меню', 'Scheduled meals'],
  menuWeeks: ['Тижні меню', 'Menu weeks'],
  plannerPreferences: ['Налаштування планувальника', 'Planner settings'],
  shoppingItems: ['Покупки', 'Shopping'],
  cookingProgress: ['Кроки приготування', 'Cooking progress'],
  cookingHistory: ['Історія приготування', 'Cooking history'],
};

type DisplayFailure = { operationId: string; records?: SyncRecordConflict[]; stagedAt?: string; critical: boolean };
const empty = () => '';
const idle = () => () => {};
const noGuestData = () => false;

export function AccountSyncPanel() {
  const { cloud } = useUserDataScope();
  const status = useSyncStatus();
  const { t } = useSettings();
  const [review, setReview] = useState<ImportReview>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'error' | 'done' | null>(null);
  const prompt = cloud?.getImportPrompt();
  const newGuestData = useSyncExternalStore(cloud?.subscribe ?? idle, cloud?.getGuestNotice ?? noGuestData);
  const serializedFailure = useSyncExternalStore(cloud?.subscribeStorage ?? idle, cloud?.getFailure ?? empty);
  const failure: DisplayFailure | undefined = serializedFailure ? JSON.parse(serializedFailure) : undefined;
  const [deferred, setDeferred] = useState<string>();
  const canShowConflict = failure && ['conflict', 'review'].includes(status) && failure.operationId !== deferred;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice(null);
    try { await action(); } catch { setNotice('error'); } finally { setBusy(false); }
  }

  function reviewImport(source: ImportSource) {
    if (cloud) void run(async () => setReview(await cloud.reviewImport(source)));
  }

  function formatRecord(record: SyncRecord | null) {
    if (!record) return t('Видалений запис', 'Deleted record');
    if (record.collection === 'pantry') {
      const amount = record.data.quantity === null ? t('Кількість не вказано', 'Quantity unknown')
        : `${record.data.quantity} ${record.data.unit}`;
      return `${record.id} · ${amount}`;
    }
    if ('recipeId' in record.data) return [record.data.recipeId,
      'servings' in record.data ? t(`${record.data.servings} порц.`, `${record.data.servings} servings`) : null,
      'text' in record.data ? record.data.text.slice(0, 140) : null].filter(Boolean).join(' · ');
    if ('displayName' in record.data) return String(record.data.displayName);
    if ('name' in record.data && record.data.name) return record.data.name;
    if (record.collection === 'settings') return [record.data.language.toUpperCase(), record.data.theme === 'dark'
      ? t('Темна тема', 'Dark theme') : t('Світла тема', 'Light theme')].join(' · ');
    if (record.collection === 'plannerPreferences') return t(`${record.data.activeWeek} · бюджет ${record.data.weeklyBudget} ₴`,
      `${record.data.activeWeek} · budget ₴${record.data.weeklyBudget}`);
    return t(...(groupLabel[record.collection] ?? ['Запис', 'Record']));
  }

  const actionsLocked = busy || status === 'offline';
  return <section className="space-y-3 border-t border-border pt-4">
    <h2 className="font-serif text-xl font-semibold">{t('Хмарне збереження', 'Cloud sync')}</h2>
    <SyncIndicator />
    {cloud && canShowConflict && <div className="space-y-3">
      {failure.critical && <p className="text-sm text-[var(--text-secondary)]">
        {t('Дані змінилися перед підтвердженням операції. Перевір актуальний стан і підтвердь дію знову.',
          'Data changed before the operation was confirmed. Review the current values and confirm the action again.')}
      </p>}
      {failure.records?.length ? <SyncConflictDetails records={failure.records} stagedAt={failure.stagedAt}
        critical={failure.critical} locked={actionsLocked}
        onChoice={(key, choice) => void run(() => cloud.resolveRecord(failure.operationId, key, choice))} /> : null}
      <div className="flex flex-wrap gap-2">
        {failure.critical && <Button variant="outline" disabled={actionsLocked} onClick={() => void run(() => cloud.resolve('discard-critical'))}>
          {t('Відхилити підготовлену дію', 'Discard the pending action')}
        </Button>}
        <Button variant="ghost" onClick={() => setDeferred(failure.operationId)}>
          {t('Вирішити пізніше', 'Resolve later')}
        </Button>
      </div>
    </div>}
    {['conflict', 'review'].includes(status) && deferred && deferred === failure?.operationId &&
      <Button variant="outline" onClick={() => setDeferred(undefined)}>{t('Переглянути конфлікт', 'Review conflict')}</Button>}
    {cloud && status === 'error' && <div className="space-y-2">
      <p className="text-sm text-[var(--text-secondary)]">{t('Не вдалося синхронізувати дані. Повтори спробу.',
        'Could not sync the data. Please try again.')}</p>
      <Button variant="outline" disabled={actionsLocked} onClick={() => void run(() => cloud.resolve('retry'))}>
        {t('Повторити', 'Retry')}
      </Button>
    </div>}
    {cloud && (prompt?.guest || prompt?.previous) && <div className="space-y-3">
      <h3 className="font-serif text-lg font-semibold">{t('Дані в цьому браузері', 'Data in this browser')}</h3>
      <div className="flex flex-wrap gap-2">
        {prompt.guest && <Button variant="outline" disabled={actionsLocked} onClick={() => reviewImport('guest')}>
          {t('Переглянути гостьові дані', 'Review guest data')}
        </Button>}
        {prompt.previous && <Button variant="outline" disabled={actionsLocked} onClick={() => reviewImport('previous')}>
          {t('Переглянути попередні локальні дані акаунта', 'Review previous local account data')}
        </Button>}
        {newGuestData && <Button variant="ghost" disabled={busy}
          onClick={() => void run(async () => { await cloud.dismissGuestImport(); setReview(undefined); })}>
          {t('Продовжити без перенесення', 'Continue without importing')}
        </Button>}
      </div>
      {review && <div className="space-y-2 rounded-xl bg-secondary p-3 text-sm">
        <p role="status">{t(`Доступно для перенесення ${review.records.length}. Вже в акаунті ${review.unchanged}. Відмінностей ${review.conflicts.length}.`,
          `${review.records.length} can be imported. ${review.unchanged} already in your account. ${review.conflicts.length} differ.`)}</p>
        {review.issues > 0 && <p>{t(`Записів, що потребують перевірки: ${review.issues}.`, `Records to review: ${review.issues}.`)}</p>}
        {review.skippedRelated > 0 && <p>{t(`Пов’язаних записів пропущено: ${review.skippedRelated}.`, `Related records skipped: ${review.skippedRelated}.`)}</p>}
        {review.conflicts.length > 0 && <details className="space-y-2">
          <summary className="cursor-pointer font-semibold">{t('Переглянути відмінності', 'Review differences')}</summary>
          <ul className="max-h-64 space-y-2 overflow-auto">
            {review.conflicts.map(({ local, cloud }) => <li key={`${local.collection}/${local.id}`} className="rounded-lg bg-background p-2 break-words">
              <p className="font-semibold">{t(...(groupLabel[local.collection] ?? ['Запис', 'Record']))}</p>
              <p>{t('Локально', 'On this device')} · {formatRecord(local)}</p>
              <p>{t('У хмарі', 'In the cloud')} · {formatRecord(cloud)}</p>
            </li>)}
          </ul>
        </details>}
        <Button variant="outline" disabled={actionsLocked || !review.records.length} onClick={() => void run(async () => {
          await cloud.importReviewed(review);
          setReview(undefined);
          setNotice('done');
        })}>{t('Перенести дані до акаунту', 'Import data into account')}</Button>
      </div>}
    </div>}
    {notice && <p role="status" className="text-sm">{notice === 'done' ? t('Дані перенесено.', 'Data imported.')
      : t('Не вдалося завершити дію. Перевір з’єднання й повтори спробу.', 'The action could not finish. Check your connection and try again.')}</p>}
  </section>;
}
