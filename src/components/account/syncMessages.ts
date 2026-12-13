import type { UserDataFailure } from '@/src/lib/firebase/userDataError';

const messages: Record<UserDataFailure, [string, string]> = {
  'permission-denied': ['Акаунт не має доступу до хмарного збереження. Спробуй увійти знову.',
    'Your account could not access cloud storage. Try signing in again.'],
  'operation-collision': ['Серверну квитанцію не вдалося звірити з цією зміною запасів. Запис залишився в черзі. Повторна спроба знову перевірить квитанцію.',
    'The server receipt could not be matched to this inventory change. The change remains queued. Retrying will check the receipt again.'],
  unavailable: ['Хмарне збереження зараз недоступне. Застосунок повторить спробу після відновлення зв’язку.',
    'Cloud storage is temporarily unavailable. The app will retry when the connection resumes.'],
  'resource-exhausted': ['Хмарне збереження тимчасово перевантажене. Спробуй пізніше.',
    'Cloud storage is temporarily busy. Try again later.'],
  storage: ['Не вдалося прочитати або зберегти дані в локальному сховищі браузера.',
    'Could not read or save data in the browser’s local storage.'],
  conflict: ['Збережений запис відрізняється від версії, яку ви редагували. Звірте зміни.', 'The saved record differs from the version you edited. Review the changes.'],
  'pantry-queue-pending': ['Спочатку синхронізуйте незавершені зміни запасів або вирішіть їхні конфлікти у профілі.',
    'First sync the pending pantry changes or resolve their conflicts in your profile.'],
  'pantry-migration-pending': ['Перенесення старих запасів у партії ще триває. Спробуйте зберегти знову.',
    'The move to pantry lots is still running. Try saving again.'],
  'pantry-migration-review': ['Не вдалося звірити старі запаси з початим перенесенням. Повторіть перевірку. Якщо повідомлення з’явиться знову, зверніться до підтримки.',
    'The old pantry could not be matched to the migration in progress. Retry the check. If this persists, contact support.'],
  'review-required': ['Пов’язані дані змінилися. Перевірте їх перед підтвердженням дії.',
    'Related data changed. Review it before confirming the action.'],
  'signed-out': ['Сеанс завершився. Увійдіть у цей акаунт знову.', 'The session ended. Sign in to this account again.'],
  'invalid-data': ['Хмарне збереження не прийняло цю зміну. Вона залишилася в черзі.',
    'Cloud storage could not accept this change. It remains queued.'],
  'incompatible-data': ['Хмарний запис має несумісний формат.', 'A cloud record has an incompatible format.'],
  retryable: ['Сервер ще обробляє зміни. Застосунок повторить перевірку.', 'The server is still processing changes. The app will check again.'],
  unknown: ['Не вдалося завершити синхронізацію. Повторіть спробу.', 'Could not complete sync. Try again.'],
};

export function syncErrorMessage(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  return typeof code === 'string' && Object.hasOwn(messages, code) ? messages[code as UserDataFailure] : messages.unknown;
}
