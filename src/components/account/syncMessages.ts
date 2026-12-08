import type { UserDataFailure } from '@/src/lib/firebase/repository';

const messages: Record<UserDataFailure, [string, string]> = {
  'permission-denied': ['Firestore відхилив доступ. Перевірте права акаунта й опубліковані правила Firestore.',
    'Firestore denied access. Check account permissions and the published Firestore rules.'],
  'operation-collision': ['Серверну квитанцію не вдалося звірити з цією зміною запасів. Запис залишився в черзі. Повторна спроба знову перевірить квитанцію.',
    'The server receipt could not be matched to this inventory change. The change remains queued. Retrying will check the receipt again.'],
  unavailable: ['Firestore зараз недоступний. Збережені на пристрої зміни синхронізуються після відновлення зв’язку.',
    'Firestore is currently unavailable. Changes saved on this device will sync when the connection resumes.'],
  'resource-exhausted': ['Firestore тимчасово обмежив запити. Збережені на пристрої зміни очікують синхронізації. Спробуйте пізніше.',
    'Firestore has temporarily limited requests. Changes saved on this device are waiting to sync. Try again later.'],
  storage: ['Не вдалося прочитати або зберегти дані в локальному сховищі браузера.',
    'Could not read or save data in the browser’s local storage.'],
  conflict: ['Запис змінився на іншому пристрої. Перевірте актуальні дані.', 'The record changed on another device. Review the current data.'],
  'review-required': ['Пов’язані дані змінилися. Перевірте їх перед підтвердженням дії.',
    'Related data changed. Review it before confirming the action.'],
  'signed-out': ['Сеанс завершився. Увійдіть у цей акаунт знову.', 'The session ended. Sign in to this account again.'],
  'invalid-data': ['Дані цієї зміни не відповідають формату Firestore. Зміна залишилася в черзі.',
    'This change does not match the Firestore data format. It remains queued.'],
  'incompatible-data': ['Хмарний запис має несумісний формат.', 'A cloud record has an incompatible format.'],
  retryable: ['Сервер ще обробляє зміни. Застосунок повторить перевірку.', 'The server is still processing changes. The app will check again.'],
  unknown: ['Не вдалося завершити синхронізацію. Повторіть спробу.', 'Could not complete sync. Try again.'],
};

export function syncErrorMessage(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  return typeof code === 'string' && Object.hasOwn(messages, code) ? messages[code as UserDataFailure] : messages.unknown;
}
