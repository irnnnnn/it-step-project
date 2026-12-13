import { useState } from 'react';
import { Button } from '@/src/components/ui/button';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import { classifySyncFailure, type SyncHealth } from '@/src/lib/firebase/syncIssues';
import type { DiscardCheck, SyncFailure } from '@/src/lib/firebase/cloudSync';
import { SyncConflictDetails } from './SyncConflictDetails';
import { syncErrorMessage } from './syncMessages';
import { useSyncHealth } from './SyncStatus';

export const queueLabel: Record<string, [string, string]> = {
  'smakota-cart': ['Домашні запаси й покупки', 'Pantry and shopping'],
  'smakota-planner': ['Планувальник меню', 'Menu planner'],
  'smakota-cookbook': ['Кулінарна книга', 'Cookbook'],
  'smakota-account-goals': ['Цілі харчування', 'Nutrition goals'],
  'smakota-account-food': ['Харчові вподобання', 'Food preferences'],
  'smakota-account-profile': ['Профіль', 'Profile'],
  'smakota-account-household': ['Домогосподарство', 'Household'],
  'smakota-account-shopping': ['Бюджет і магазини', 'Budget and stores'],
  'smakota-account-display': ['Налаштування застосунку', 'App settings'],
  'smakota-account-recent': ['Нещодавні рецепти', 'Recent recipes'],
  'smakota-account-recommendations': ['Рекомендації рецептів', 'Recipe recommendations'],
};

const healthLabel: Record<SyncHealth, [string, string]> = {
  saved: ['Усі зміни збережено', 'All changes saved'],
  saving: ['Зберігаємо зміни…', 'Saving changes…'],
  offline: ['Очікуємо підключення до інтернету', 'Waiting for an internet connection'],
  attention: ['Потрібна увага: частину змін не збережено', 'Needs attention: some changes are not saved'],
  conflict: ['Потрібно вирішити конфлікт', 'A conflict needs your attention'],
  reauth: ['Потрібно увійти знову', 'You need to sign in again'],
};

const discardBlocked: Partial<Record<DiscardCheck, [string, string]>> = {
  'server-result-unknown': ['Цю зміну не можна відхилити: невідомо, чи сервер уже її застосував.',
    'This change cannot be discarded: the server may already have applied it.'],
  'dependent-changes': ['Цю зміну не можна відхилити окремо: пізніші зміни в черзі залежать від неї.',
    'This change cannot be discarded on its own: later queued changes depend on it.'],
  'critical-action': ['Дію із запасами можна лише повторити: сервер ще не відхилив її остаточно.',
    'This inventory action can only be retried: the server has not finally rejected it.'],
};

function formatTime(iso: string | number | undefined, language: string) {
  if (iso === undefined) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(language === 'uk' ? 'uk-UA' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** Account-wide sync state, the queue's problem changes and their safe recovery actions. */
export function SyncRecoveryPanel({ busy, run }: { busy: boolean; run: (action: () => Promise<void>) => Promise<void> }) {
  const { cloud } = useUserDataScope();
  const { t, language } = useSettings();
  const { health, status, summary } = useSyncHealth();
  const [deferred, setDeferred] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<string>();
  const [discardNotice, setDiscardNotice] = useState<[string, string]>();
  const [diagnostics, setDiagnostics] = useState<string>();
  const [copied, setCopied] = useState(false);
  if (!cloud) return null;
  const { connection, failures, pending, lastSyncedAt, retryAt } = summary;
  const actionsLocked = busy || status === 'offline';
  const connectionIssue = connection ? classifySyncFailure(connection, navigator.onLine) : undefined;
  const lastSync = formatTime(lastSyncedAt, language);
  const nextRetry = formatTime(retryAt, language);

  async function discard(failure: SyncFailure) {
    setConfirming(undefined);
    await run(async () => {
      const result = await cloud!.discardOperation(failure.operationId);
      setDiscardNotice(result === 'allowed' ? ['Локальну зміну відхилено. Дані оновлено з хмари.', 'The local change was discarded. Data was refreshed from the cloud.']
        : discardBlocked[result] ?? ['Зміну не відхилено.', 'The change was not discarded.']);
    });
  }

  function showDiagnostics() {
    setCopied(false);
    try { setDiagnostics(JSON.stringify(cloud!.getDiagnostics(), null, 2)); }
    catch { setDiagnostics(''); }
  }

  return <div className="space-y-3">
    <div className="space-y-1" data-sync-health={health}>
      {/* Offline and conflict states are already announced by the notice above the profile. */}
      {health !== 'offline' && health !== 'conflict' && <p role="status" className="text-sm font-semibold">{t(...healthLabel[health])}</p>}
      {pending > 0 && <p className="text-sm text-[var(--text-secondary)]">
        {t(`Змін, ще не збережених у хмарі: ${pending}. Вони зберігаються на цьому пристрої.`,
          `Changes not yet saved to the cloud: ${pending}. They are kept on this device.`)}
      </p>}
      {lastSync && <p className="text-sm text-[var(--text-secondary)]">
        {t(`Остання успішна синхронізація на цьому пристрої: ${lastSync}`, `Last successful sync on this device: ${lastSync}`)}
      </p>}
    </div>

    {connectionIssue && <div className="space-y-2">
      <p className="text-sm text-[var(--text-secondary)]">{t(...connectionIssue.message)}</p>
      <p className="text-sm text-[var(--text-secondary)]">{t(...connectionIssue.hint)}</p>
      {connectionIssue.autoRetry && nextRetry && status !== 'offline' && <p className="text-sm text-[var(--text-secondary)]">
        {t(`Наступна автоматична спроба: ${nextRetry}`, `Next automatic attempt: ${nextRetry}`)}
      </p>}
      {status !== 'offline' && <Button variant="outline" disabled={actionsLocked} onClick={() => void run(() => cloud.resolve('retry'))}>
        {t('Повторити', 'Retry')}
      </Button>}
    </div>}

    {failures.map((failure) => {
      const postponed = deferred.includes(failure.operationId);
      const conflict = failure.status === 'conflict' || failure.status === 'review';
      const issue = classifySyncFailure(failure.code);
      const blocked = discardBlocked[failure.discard];
      const autoRetry = failure.retryAt !== undefined;
      return <div key={failure.operationId} className="space-y-2 rounded-xl border border-border p-3" data-sync-failure={issue.code}>
        <h3 className="font-medium">{t(...(queueLabel[failure.key] ?? ['Зміна в черзі', 'Queued change']))}</h3>
        {postponed ? <Button variant="outline" onClick={() => setDeferred(deferred.filter((id) => id !== failure.operationId))}>
          {t('Переглянути конфлікт', 'Review conflict')}
        </Button> : <>
          <p className="text-sm text-[var(--text-secondary)]">{t(...syncErrorMessage(failure))}</p>
          {!conflict && <p className="text-sm text-[var(--text-secondary)]">{autoRetry
            ? t(`Застосунок повторить спробу автоматично (спроба ${(failure.attempts ?? 0) + 1}).`,
              `The app will retry automatically (attempt ${(failure.attempts ?? 0) + 1}).`)
            : t(...issue.hint)}</p>}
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
            {!failure.critical && failure.discard === 'allowed' && confirming !== failure.operationId &&
              <Button variant="ghost" disabled={actionsLocked} onClick={() => setConfirming(failure.operationId)}>
                {t('Відхилити цю локальну зміну', 'Discard this local change')}
              </Button>}
          </div>
          {!failure.critical && blocked && !conflict && <p className="text-sm text-[var(--text-secondary)]">{t(...blocked)}</p>}
          {confirming === failure.operationId && <div role="alertdialog" aria-label={t('Підтвердження відхилення', 'Confirm discard')}
            className="space-y-2 rounded-lg bg-secondary p-3 text-sm">
            <p>{t('Ця зміна не потрапить у хмару, а дані цього розділу на пристрої замінить версія з хмари. Інші зміни в черзі залишаться. Скасувати це не можна.',
              'This change will not reach the cloud, and this section on the device will be replaced by the cloud version. Other queued changes stay. This cannot be undone.')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setConfirming(undefined)}>{t('Залишити зміну', 'Keep the change')}</Button>
              <Button disabled={actionsLocked} onClick={() => void discard(failure)}>
                {t('Так, відхилити', 'Yes, discard')}
              </Button>
            </div>
          </div>}
        </>}
      </div>;
    })}
    {discardNotice && <p role="status" className="text-sm">{t(...discardNotice)}</p>}

    <div className="space-y-2 text-sm">
      <Button variant="ghost" size="sm" aria-expanded={diagnostics !== undefined}
        onClick={() => diagnostics === undefined ? showDiagnostics() : setDiagnostics(undefined)}>
        {diagnostics === undefined ? t('Показати технічні відомості для підтримки', 'Show technical details for support')
          : t('Сховати технічні відомості', 'Hide technical details')}
      </Button>
      {diagnostics !== undefined && <div className="space-y-2">
        <p className="text-[var(--text-secondary)]">{t('Лише коди помилок, стан черги й версії. Без пошти, ідентифікатора акаунта, ключів і даних про продукти.',
          'Only error codes, queue state and versions. No email, account ID, keys or food data.')}</p>
        <pre aria-label={t('Діагностика синхронізації', 'Sync diagnostics')} className="max-h-64 overflow-auto rounded-lg bg-secondary p-2 text-xs">{diagnostics}</pre>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={showDiagnostics}>{t('Оновити', 'Refresh')}</Button>
          <Button variant="outline" size="sm" onClick={() => void navigator.clipboard?.writeText(diagnostics)
            .then(() => setCopied(true), () => setCopied(false))}>{t('Скопіювати', 'Copy')}</Button>
        </div>
        {copied && <p role="status">{t('Скопійовано.', 'Copied.')}</p>}
      </div>}
    </div>
  </div>;
}
