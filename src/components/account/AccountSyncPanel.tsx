import { useState } from 'react';
import { Button } from '@/src/components/ui/button';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import { SyncIndicator, useSyncStatus } from './SyncStatus';
import type { ImportReview, ImportSource } from '@/src/lib/firebase/cloudSync';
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

export function AccountSyncPanel() {
  const { cloud } = useUserDataScope();
  const status = useSyncStatus();
  const { t } = useSettings();
  const [review, setReview] = useState<ImportReview>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'error' | 'done' | null>(null);
  const prompt = cloud?.getImportPrompt();

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice(null);
    try { await action(); } catch { setNotice('error'); } finally { setBusy(false); }
  }

  function reviewImport(source: ImportSource) {
    if (cloud) void run(async () => setReview(await cloud.reviewImport(source)));
  }

  function resolve(action: 'retry' | 'cloud' | 'local') {
    if (cloud) void run(() => cloud.resolve(action));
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
    {cloud && (status === 'conflict' || status === 'error') && <div className="space-y-2">
      {status === 'conflict' && <p className="text-sm text-muted-foreground">
        {cloud.failureIsCritical()
          ? t('Дані змінилися на іншому пристрої. Прийми хмарні дані й підтвердь дію повторно.', 'Data changed on another device. Accept the cloud version, then review and confirm the action again.')
          : t('Цей запис також змінився в хмарі. Вибери, яку версію зберегти.', 'This record also changed in the cloud. Choose which version to keep.')}
      </p>}
      <div className="flex flex-wrap gap-2">
        {status === 'error' && <Button variant="outline" disabled={actionsLocked} onClick={() => resolve('retry')}>
          {t('Повторити', 'Retry')}
        </Button>}
        <Button variant="outline" disabled={actionsLocked} onClick={() => resolve('cloud')}>
          {t('Використати хмарну версію', 'Use cloud version')}
        </Button>
        {status === 'conflict' && !cloud.failureIsCritical() && <Button variant="outline" disabled={actionsLocked}
          onClick={() => resolve('local')}>{t('Зберегти моє редагування', 'Keep my edit')}</Button>}
      </div>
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
        {prompt.guest && <Button variant="ghost" disabled={busy} onClick={() => { cloud.dismissGuestImport(); setReview(undefined); }}>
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
          cloud.dismissGuestImport();
          setReview(undefined);
          setNotice('done');
        })}>{t('Перенести дані до акаунту', 'Import data into account')}</Button>
      </div>}
    </div>}
    {notice && <p role="status" className="text-sm">{notice === 'done' ? t('Дані перенесено.', 'Data imported.')
      : t('Не вдалося завершити дію. Перевір з’єднання та повтори перегляд.', 'The action could not finish. Check your connection and review again.')}</p>}
  </section>;
}
