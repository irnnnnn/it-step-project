import type { UserDataFailure } from '@/src/lib/firebase/repository';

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
  conflict: ['Запис змінився на іншому пристрої. Перевірте актуальні дані.', 'The record changed on another device. Review the current data.'],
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
