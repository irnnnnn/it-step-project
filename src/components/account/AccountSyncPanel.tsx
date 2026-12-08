import { useState, useSyncExternalStore } from 'react';
import { Button } from '@/src/components/ui/button';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import { SyncIndicator, useSyncStatus } from './SyncStatus';
import type { ImportReview, ImportSource, SyncFailure } from '@/src/lib/firebase/cloudSync';
import { SyncConflictDetails } from './SyncConflictDetails';
import { syncErrorMessage } from './syncMessages';
import type { UserDataFailure } from '@/src/lib/firebase/repository';
import type { SyncRecord } from '@/src/lib/firebase/syncRecords';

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

type DisplayFailures = { connection?: UserDataFailure; failures: SyncFailure[] };
const queueLabel: Record<string, [string, string]> = {
  'smakota-cart': ['Домашні запаси й покупки', 'Pantry and shopping'],
  'smakota-planner': ['Планувальник меню', 'Menu planner'],
  'smakota-cookbook': ['Кулінарна книга', 'Cookbook'],
  'smakota-account-goals': ['Цілі харчування', 'Nutrition goals'],
  'smakota-account-food': ['Харчові вподобання', 'Food preferences'],
  'smakota-account-profile': ['Профіль', 'Profile'],
};
const empty = () => '';
const idle = () => () => {};
const noGuestData = () => false;

export function AccountSyncPanel() {
  const { cloud } = useUserDataScope();
  const status = useSyncStatus();
  const { t } = useSettings();
  const [review, setReview] = useState<ImportReview>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'done' | [string, string] | null>(null);
  const [unacknowledgedImport, setUnacknowledgedImport] = useState<string[]>();
  const prompt = cloud?.getImportPrompt();
  const newGuestData = useSyncExternalStore(cloud?.subscribe ?? idle, cloud?.getGuestNotice ?? noGuestData);
  const serializedFailure = useSyncExternalStore(cloud?.subscribeFailures ?? idle, cloud?.getFailures ?? empty);
  const { connection, failures }: DisplayFailures = serializedFailure ? JSON.parse(serializedFailure) : { failures: [] };
  const [deferred, setDeferred] = useState<string[]>([]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice(null);
    try { await action(); } catch (error) { setNotice(syncErrorMessage(error)); }
    finally { setBusy(false); }
  }

  async function confirmGuestImport(fingerprints: string[]) {
    if (!cloud) return;
    try {
      await cloud.dismissGuestImport(fingerprints);
      setUnacknowledgedImport(undefined);
      setNotice('done');
    } catch {
      setNotice(['Дані перенесено до Firestore. Браузер не зберіг рішення про перенесення.',
        'The data was imported into Firestore. The browser could not save the import decision.']);
    }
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
    {cloud && connection && <div className="space-y-2">
      <p className="text-sm text-[var(--text-secondary)]">{t(...syncErrorMessage({ code: connection }))}</p>
      {status !== 'offline' && <Button variant="outline" disabled={actionsLocked} onClick={() => void run(() => cloud.resolve('retry'))}>
        {t('Повторити', 'Retry')}
      </Button>}
    </div>}
    {cloud && failures.map((failure) => {
      const postponed = deferred.includes(failure.operationId);
      const conflict = failure.status === 'conflict' || failure.status === 'review';
      return <div key={failure.operationId} className="space-y-2 rounded-xl border border-border p-3">
        <h3 className="font-medium">{t(...(queueLabel[failure.key] ?? ['Зміна в черзі', 'Queued change']))}</h3>
        {postponed ? <Button variant="outline" onClick={() => setDeferred(deferred.filter((id) => id !== failure.operationId))}>
          {t('Переглянути конфлікт', 'Review conflict')}
        </Button> : <>
          <p className="text-sm text-[var(--text-secondary)]">{t(...syncErrorMessage(failure))}</p>
          {failure.records?.length ? <SyncConflictDetails records={failure.records} stagedAt={failure.stagedAt}
            critical={failure.critical} locked={actionsLocked} onChoice={(key, choice) =>
              void run(() => cloud.resolveRecord(failure.operationId, key, choice))} /> : null}
          <div className="flex flex-wrap gap-2">
            {failure.status === 'review' && failure.critical &&
              <Button variant="outline" disabled={actionsLocked} onClick={() =>
                void run(() => cloud.resolve('discard-critical', failure.operationId))}>
                {t('Відхилити підготовлену дію', 'Discard the pending action')}
              </Button>}
            {conflict ? <Button variant="ghost" onClick={() => setDeferred([...deferred, failure.operationId])}>
              {t('Вирішити пізніше', 'Resolve later')}
            </Button> : <Button variant="outline" disabled={actionsLocked} onClick={() =>
              void run(() => cloud.resolve('retry', failure.operationId))}>
              {failure.code === 'operation-collision' ? t('Повторно перевірити квитанцію', 'Check the receipt again') : t('Повторити', 'Retry')}
            </Button>}
          </div>
        </>}
      </div>;
    })}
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
          if (review.guestFingerprints) {
            setUnacknowledgedImport(review.guestFingerprints);
            await confirmGuestImport(review.guestFingerprints);
          } else setNotice('done');
        })}>{t('Перенести дані до акаунту', 'Import data into account')}</Button>
      </div>}
    </div>}
    {notice && <p role="status" className="text-sm">{notice === 'done' ? t('Дані перенесено.', 'Data imported.') : t(...notice)}</p>}
    {unacknowledgedImport && <Button variant="outline" disabled={busy} onClick={() =>
      void run(() => confirmGuestImport(unacknowledgedImport))}>
      {t('Зберегти рішення на цьому пристрої', 'Save the decision on this device')}
    </Button>}
  </section>;
}
