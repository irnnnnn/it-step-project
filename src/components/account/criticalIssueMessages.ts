import type { CriticalIssue, CriticalKind } from '@/src/lib/firebase/cloudSync';
import { classifySyncFailure } from '@/src/lib/firebase/syncIssues';

type Message = [string, string];
const subject: Record<CriticalKind, Message> = {
  cook: ['Приготування не записано, запаси не змінено.', 'Cooking was not recorded and the pantry was not changed.'],
  'undo-cook': ['Списання не скасовано, запаси не змінено.', 'The deduction was not undone and the pantry was not changed.'],
  purchase: ['Покупки не перенесено, запаси не змінено.', 'Purchases were not transferred and the pantry was not changed.'],
};
const stale: Record<CriticalKind, Message> = {
  cook: ['Запаси змінилися. Перевірте кількості й підтвердьте ще раз.', 'Your pantry changed. Review the amounts and confirm again.'],
  'undo-cook': ['Запас змінився після приготування. Перевірте актуальні партії та кількості.',
    'Stock has changed since cooking. Check the current lots and amounts.'],
  purchase: ['Список або запаси змінилися. Перевірте їх і підтвердьте ще раз.', 'The list or pantry changed. Review the items and confirm again.'],
};

const join = (first: Message, second: Message): Message => [`${first[0]} ${second[0]}`, `${first[1]} ${second[1]}`];

/** Explain a failed pantry action by its actual cause instead of always blaming changed stock. */
export function criticalIssueMessage(kind: CriticalKind, issue: CriticalIssue | undefined): Message {
  if (!issue || issue.reason === 'stock-changed') return stale[kind];
  switch (issue.reason) {
    case 'offline':
      return join(subject[kind], ['Немає підключення до інтернету. Спробуйте, коли зв’язок відновиться.', 'There is no internet connection. Try again once you are back online.']);
    case 'not-synced':
      return join(subject[kind], ['Дані акаунта ще завантажуються. Зачекайте кілька секунд і повторіть.', 'Your account data is still loading. Wait a few seconds and try again.']);
    case 'queue-busy':
      return join(subject[kind], ['Спочатку мають зберегтися попередні зміни запасів, меню чи покупок. Перевірте стан збереження в профілі.',
        'Earlier pantry, menu or shopping changes must be saved first. Check sync status in your profile.']);
    case 'still-saving':
      return ['Дія ще зберігається на сервері. Не повторюйте її: запаси буде змінено лише один раз. Стан оновиться автоматично.',
        'The action is still being saved. Do not repeat it: the pantry will change only once. The status updates automatically.'];
    case 'signed-out':
      return join(subject[kind], ['Сеанс завершився. Увійдіть в акаунт знову.', 'The session ended. Sign in again.']);
    case 'storage':
      return join(subject[kind], ['Браузер не зміг зберегти дані локально.', 'The browser could not save data locally.']);
    case 'rejected': {
      const failure = classifySyncFailure(issue.code, navigator.onLine);
      if (failure.code === 'revision-conflict' || failure.code === 'review-required') return stale[kind];
      return join(subject[kind], failure.message as Message);
    }
    default:
      return join(subject[kind], ['Не вдалося зберегти дію. Повторіть спробу.', 'Could not save the action. Try again.']);
  }
}
