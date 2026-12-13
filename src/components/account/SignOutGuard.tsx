import { useState } from 'react';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useAuth } from '@/src/context/AuthContext';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { useSettings } from '@/src/context/SettingsContext';
import { useAccountName } from '@/src/context/PersonalizationContext';
import type { CloudSync } from '@/src/lib/firebase/cloudSync';
import { classifySyncFailure } from '@/src/lib/firebase/syncIssues';

type Unsaved = ReturnType<CloudSync['getUnsavedSummary']>;

/** Download everything this device holds for the account, including changes not yet in the cloud. */
export function downloadAccountExport(cloud: CloudSync, account: { uid: string; email?: string | null; displayName?: string }) {
  const data = { exportedAt: new Date().toISOString(), account, ...cloud.exportAccountData() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'smakota-account.json';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Sign-out that first checks the account's sync queue. With everything saved it
 * signs out at once; otherwise it explains what stays on this device.
 */
export function useGuardedSignOut() {
  const { cloud } = useUserDataScope();
  const auth = useAuth();
  const [unsaved, setUnsaved] = useState<Unsaved | null>(null);
  const [checking, setChecking] = useState(false);
  const clean = (summary: Unsaved) => summary.pending === 0 && !summary.failed && !summary.conflicts;
  async function requestSignOut() {
    if (checking) return;
    let summary = cloud?.getUnsavedSummary();
    // Queued edits without problems usually finish within a moment: give them a bounded chance first.
    if (cloud && summary && !clean(summary) && !summary.failed && !summary.conflicts && navigator.onLine) {
      setChecking(true);
      const deadline = Date.now() + 20_000;
      try {
        for (;;) {
          summary = await cloud.syncNow();
          if (clean(summary) || summary.failed || summary.conflicts || !navigator.onLine || Date.now() >= deadline) break;
          await new Promise((resolve) => window.setTimeout(resolve, 750));
        }
      } catch { /* The dialog below explains the state. */ }
      finally { setChecking(false); }
    }
    if (!summary || clean(summary)) {
      void auth.signOut();
      return;
    }
    setUnsaved(summary);
  }
  const dialog = unsaved && cloud ? <SignOutGuardDialog cloud={cloud} unsaved={unsaved} onUpdate={setUnsaved}
    onClose={() => setUnsaved(null)} /> : null;
  return { requestSignOut: () => { void requestSignOut(); }, checking, dialog };
}

function SignOutGuardDialog({ cloud, unsaved, onUpdate, onClose }: {
  cloud: CloudSync;
  unsaved: Unsaved;
  onUpdate: (summary: Unsaved) => void;
  onClose: () => void;
}) {
  const { t } = useSettings();
  const auth = useAuth();
  const displayName = useAccountName();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<[string, string]>();
  const clean = unsaved.pending === 0 && !unsaved.failed && !unsaved.conflicts;
  const connection = unsaved.connection ? classifySyncFailure(unsaved.connection, navigator.onLine) : undefined;

  async function syncNow() {
    setBusy(true);
    setNotice(undefined);
    try {
      const next = await cloud.syncNow();
      onUpdate(next);
      if (!navigator.onLine) setNotice(['Немає підключення до інтернету. Зміни залишаються на цьому пристрої.', 'No internet connection. Changes stay on this device.']);
      else if (next.pending) setNotice(['Не всі зміни вдалося зберегти. Перевір стан збереження в профілі.', 'Not all changes could be saved. Check sync status in your profile.']);
    } catch {
      setNotice(['Не вдалося запустити синхронізацію.', 'Could not start sync.']);
    } finally { setBusy(false); }
  }

  function exportData() {
    setNotice(undefined);
    try {
      downloadAccountExport(cloud, { uid: cloud.uid, email: auth.user?.email, displayName });
      setNotice(['Файл із даними збережено.', 'The data file was saved.']);
    } catch { setNotice(['Не вдалося експортувати дані.', 'Could not export your data.']); }
  }

  function signOut() {
    onClose();
    void auth.signOut();
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-w-lg">
      <div className="space-y-4 p-5 sm:p-6 [&_button]:h-auto [&_button]:min-h-11 [&_button]:whitespace-normal">
        <div className="space-y-2 pr-10">
          <DialogTitle>{clean ? t('Усі зміни збережено', 'All changes saved') : t('Є незбережені зміни', 'There are unsaved changes')}</DialogTitle>
          <DialogDescription>{clean ? t('Тепер можна безпечно вийти з акаунта.', 'You can now sign out safely.')
            : t(`Ще не збережено в хмарі: ${unsaved.pending}.`, `Not yet saved to the cloud: ${unsaved.pending}.`)}
          </DialogDescription>
        </div>
        {!clean && <ul className="list-disc space-y-1 pl-5 text-sm">
          {unsaved.conflicts > 0 && <li>{t(`Конфліктів, які потрібно вирішити: ${unsaved.conflicts}.`, `Conflicts to resolve: ${unsaved.conflicts}.`)}</li>}
          {unsaved.failed > 0 && <li>{t(`Змін із помилкою збереження: ${unsaved.failed}.`, `Changes that failed to save: ${unsaved.failed}.`)}</li>}
          {connection && <li>{t(...connection.message)}</li>}
          <li>{t('Якщо вийти зараз, ці зміни залишаться лише в цьому браузері й лише для цього акаунта. Вони синхронізуються, коли ти знову ввійдеш у нього. Інший акаунт або гостьовий режим їх не побачить.',
            'If you sign out now, these changes stay only in this browser and only for this account. They sync when you sign in to it again. Another account or guest mode will not see them.')}</li>
          <li>{t('Не обирай вихід зі збереженням змін на чужому або спільному пристрої.', 'Do not keep changes on someone else’s or a shared device.')}</li>
        </ul>}
        {notice && <p role="status" className="text-sm">{t(...notice)}</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{t('Залишитися в акаунті', 'Stay signed in')}</Button>
          {!clean && <Button type="button" variant="outline" disabled={busy} onClick={() => void syncNow()}>
            {busy ? t('Зберігаємо…', 'Saving…') : t('Спробувати зберегти зараз', 'Try to save now')}
          </Button>}
          {!clean && <Button type="button" variant="outline" disabled={busy} onClick={exportData}>{t('Завантажити копію даних', 'Download a copy of the data')}</Button>}
          <Button type="button" variant={clean ? 'default' : 'ghost'} disabled={busy} onClick={signOut}>
            {clean ? t('Вийти з акаунта', 'Sign out') : t('Вийти, залишивши зміни на цьому пристрої', 'Sign out and keep changes on this device')}
          </Button>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
