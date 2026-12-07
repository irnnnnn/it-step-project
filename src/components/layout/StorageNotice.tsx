import { useSyncExternalStore } from 'react';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import { getStorageFailures, subscribeStorageFailures, userStorage } from '@/src/lib/localStorage';

export function StorageNotice() {
  const failures = useSyncExternalStore(subscribeStorageFailures, getStorageFailures);
  const { t } = useSettings();
  const { ownsKey } = useUserDataScope();
  const visibleFailures = [...failures].filter(([key]) => ownsKey(key));
  const reasons = new Set(visibleFailures.map(([, reason]) => reason));
  if (reasons.size === 0) return null;
  const recoverable = visibleFailures.filter(([, reason]) => reason === 'incompatible' || reason === 'damaged');
  function downloadSnapshot() {
    const records = recoverable.flatMap(([key]) => {
      const result = userStorage.read(key);
      return result.ok && result.value !== null ? [[key, result.value]] : [];
    });
    if (!records.length) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(Object.fromEntries(records), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'smakota-recovery.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <aside role="status" className="border-b border-amber-300/50 bg-amber-50 px-4 py-2 text-center text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      {reasons.has('incompatible') && <p>{t('Частину збережених даних не вдалося відкрити. Вихідні дані збережено в браузері.', 'Some saved data could not be opened. The original data is still in your browser.')}</p>}
      {reasons.has('damaged') && <p>{t('Деякі поля збережених даних потребують відновлення. Можна завантажити вихідні дані.', 'Some saved fields need recovery. You can download the original data.')}</p>}
      {recoverable.length > 0 && <button type="button" onClick={downloadSnapshot} className="font-semibold underline">
        {t('Завантажити дані для відновлення', 'Download recovery data')}
      </button>}
      {reasons.has('quota') && <p>{t('Пам’ять браузера заповнена. Останні зміни могли не зберегтися.', 'Browser storage is full. Your latest changes may not have been saved.')}</p>}
      {(reasons.has('read') || reasons.has('write') || reasons.has('coordination')) && <p>{t('Збереження даних у браузері недоступне. Перевір дозволи браузера й повтори дію.', 'Browser storage is unavailable. Check your browser permissions and try again.')}</p>}
    </aside>
  );
}
