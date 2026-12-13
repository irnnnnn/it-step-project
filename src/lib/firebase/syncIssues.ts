import type { UserDataFailure } from './userDataError';

/**
 * One user-facing classification for every sync failure. Low-level codes from
 * Firestore, local storage and the queue map onto these categories, so every
 * screen shows the same message and offers the same safe recovery.
 */
export type SyncIssueCode =
  | 'offline'
  | 'network-unavailable'
  | 'timeout'
  | 'quota-exceeded'
  | 'contention'
  | 'permission-denied'
  | 'unauthenticated'
  | 'validation-error'
  | 'incompatible-data'
  | 'revision-conflict'
  | 'review-required'
  | 'operation-collision'
  | 'pending-operations'
  | 'migration-in-progress'
  | 'migration-required'
  | 'local-storage'
  | 'internal-error';

/** What the user can safely do next. */
export type SyncRecovery =
  | 'wait-for-network'
  | 'retry'
  | 'sign-in-again'
  | 'review-changes'
  | 'finish-queue'
  | 'check-storage'
  | 'reload';

export interface SyncIssue {
  code: SyncIssueCode;
  /** A repeated attempt can succeed without the user changing anything. */
  retryable: boolean;
  /** The app retries on its own, with a growing delay. */
  autoRetry: boolean;
  /** The Firebase session has to be renewed. */
  reauth: boolean;
  /** The user must decide between versions or review the action. */
  manual: boolean;
  recovery: SyncRecovery;
  message: readonly [string, string];
  hint: readonly [string, string];
}

type Definition = Omit<SyncIssue, 'code'>;
const temporary = { retryable: true, autoRetry: true, reauth: false, manual: false } as const;

const issues: Record<SyncIssueCode, Definition> = {
  offline: { ...temporary, recovery: 'wait-for-network',
    message: ['Немає підключення до інтернету. Хмарне збереження зараз недоступне.', 'No internet connection. Cloud storage is unavailable right now.'],
    hint: ['Зміни, які вже в черзі, синхронізуються автоматично після відновлення зв’язку.', 'Queued changes sync automatically once you are back online.'] },
  'network-unavailable': { ...temporary, recovery: 'wait-for-network',
    message: ['Хмарне збереження зараз недоступне. Застосунок повторить спробу після відновлення зв’язку.',
      'Cloud storage is temporarily unavailable. The app will retry when the connection resumes.'],
    hint: ['Зміни залишаються в черзі на цьому пристрої.', 'Your changes stay queued on this device.'] },
  timeout: { ...temporary, recovery: 'retry',
    message: ['Сервер не відповів вчасно. Зміни залишилися в черзі.', 'The server did not respond in time. Your changes remain queued.'],
    hint: ['Застосунок повторить спробу автоматично. Можна натиснути «Повторити».', 'The app will retry automatically. You can also press Retry.'] },
  'quota-exceeded': { ...temporary, recovery: 'retry',
    message: ['Хмарне збереження тимчасово перевантажене. Спробуй пізніше.', 'Cloud storage is temporarily busy. Try again later.'],
    hint: ['Повторні спроби відбуваються рідше, щоб не перевантажувати сервер.', 'Retries slow down so the server is not overloaded.'] },
  contention: { ...temporary, recovery: 'retry',
    message: ['Сервер ще обробляє зміни. Застосунок повторить перевірку.', 'The server is still processing changes. The app will check again.'],
    hint: ['Нічого робити не потрібно.', 'No action is needed.'] },
  'permission-denied': { retryable: true, autoRetry: false, reauth: true, manual: false, recovery: 'sign-in-again',
    message: ['Акаунт не має доступу до хмарного збереження. Спробуй увійти знову.',
      'Your account could not access cloud storage. Try signing in again.'],
    hint: ['Незбережені зміни залишаться на цьому пристрої для цього акаунта.', 'Unsaved changes stay on this device for this account.'] },
  unauthenticated: { retryable: true, autoRetry: false, reauth: true, manual: false, recovery: 'sign-in-again',
    message: ['Сеанс завершився. Увійдіть у цей акаунт знову.', 'The session ended. Sign in to this account again.'],
    hint: ['Після входу в той самий акаунт черга змін продовжить синхронізацію.', 'After you sign in to the same account, the queue resumes syncing.'] },
  'validation-error': { retryable: false, autoRetry: false, reauth: false, manual: true, recovery: 'review-changes',
    message: ['Хмарне збереження не прийняло цю зміну. Вона залишилася в черзі.',
      'Cloud storage could not accept this change. It remains queued.'],
    hint: ['Можна повторити спробу або відхилити саме цю локальну зміну.', 'You can retry or discard just this local change.'] },
  'incompatible-data': { retryable: false, autoRetry: false, reauth: false, manual: false, recovery: 'reload',
    message: ['Хмарний запис має несумісний формат.', 'A cloud record has an incompatible format.'],
    hint: ['Онови сторінку: можливо, доступна новіша версія застосунку.', 'Reload the page: a newer version of the app may be available.'] },
  'revision-conflict': { retryable: false, autoRetry: false, reauth: false, manual: true, recovery: 'review-changes',
    message: ['Збережений запис відрізняється від версії, яку ви редагували. Звірте зміни.',
      'The saved record differs from the version you edited. Review the changes.'],
    hint: ['Обери, яку версію залишити. Інші зміни синхронізуються далі.', 'Choose which version to keep. Other changes keep syncing.'] },
  'review-required': { retryable: false, autoRetry: false, reauth: false, manual: true, recovery: 'review-changes',
    message: ['Пов’язані дані змінилися. Перевірте їх перед підтвердженням дії.',
      'Related data changed. Review it before confirming the action.'],
    hint: ['Дію не застосовано. Її можна відхилити й повторити з актуальними даними.', 'The action was not applied. Discard it and repeat it with current data.'] },
  'operation-collision': { retryable: true, autoRetry: true, reauth: false, manual: false, recovery: 'retry',
    message: ['Серверну квитанцію не вдалося звірити з цією зміною запасів. Запис залишився в черзі. Повторна спроба знову перевірить квитанцію.',
      'The server receipt could not be matched to this inventory change. The change remains queued. Retrying will check the receipt again.'],
    hint: ['Результат на сервері невідомий, тому цю зміну не можна відхилити.', 'The server result is unknown, so this change cannot be discarded.'] },
  'pending-operations': { retryable: true, autoRetry: true, reauth: false, manual: false, recovery: 'finish-queue',
    message: ['Спочатку синхронізуйте незавершені зміни запасів або вирішіть їхні конфлікти у профілі.',
      'First sync the pending pantry changes or resolve their conflicts in your profile.'],
    hint: ['Відкрий «Стан збереження», щоб побачити зміни в черзі.', 'Open sync status to see the queued changes.'] },
  'migration-in-progress': { ...temporary, recovery: 'retry',
    message: ['Перенесення старих запасів у партії ще триває. Спробуйте зберегти знову.',
      'The move to pantry lots is still running. Try saving again.'],
    hint: ['Перенесення продовжиться з місця зупинки.', 'The migration resumes where it stopped.'] },
  'migration-required': { retryable: true, autoRetry: false, reauth: false, manual: true, recovery: 'retry',
    message: ['Не вдалося звірити старі запаси з початим перенесенням. Повторіть перевірку. Якщо повідомлення з’явиться знову, зверніться до підтримки.',
      'The old pantry could not be matched to the migration in progress. Retry the check. If this persists, contact support.'],
    hint: ['Старі запаси не змінено.', 'The old pantry was not changed.'] },
  'local-storage': { retryable: true, autoRetry: false, reauth: false, manual: false, recovery: 'check-storage',
    message: ['Не вдалося прочитати або зберегти дані в локальному сховищі браузера.',
      'Could not read or save data in the browser’s local storage.'],
    hint: ['Перевір, чи браузер не в приватному режимі й чи є вільне місце.', 'Check that the browser is not in private mode and has free space.'] },
  'internal-error': { retryable: true, autoRetry: true, reauth: false, manual: false, recovery: 'retry',
    message: ['Не вдалося завершити синхронізацію. Повторіть спробу.', 'Could not complete sync. Try again.'],
    hint: ['Зміни залишаються в черзі на цьому пристрої.', 'Your changes stay queued on this device.'] },
};

const fromFailure: Record<UserDataFailure, SyncIssueCode> = {
  unavailable: 'network-unavailable',
  timeout: 'timeout',
  'resource-exhausted': 'quota-exceeded',
  retryable: 'contention',
  'permission-denied': 'permission-denied',
  unauthenticated: 'unauthenticated',
  'signed-out': 'unauthenticated',
  'invalid-data': 'validation-error',
  'incompatible-data': 'incompatible-data',
  conflict: 'revision-conflict',
  'review-required': 'review-required',
  'operation-collision': 'operation-collision',
  'pantry-queue-pending': 'pending-operations',
  'pantry-migration-pending': 'migration-in-progress',
  'pantry-migration-review': 'migration-required',
  storage: 'local-storage',
  unknown: 'internal-error',
};

export function isSyncIssueCode(code: unknown): code is SyncIssueCode {
  return typeof code === 'string' && Object.hasOwn(issues, code);
}

/** Classify a low-level failure code, an error object or an issue code. */
export function classifySyncFailure(failure: unknown, online = true): SyncIssue {
  const raw = failure && typeof failure === 'object' && 'code' in failure ? (failure as { code: unknown }).code : failure;
  let code: SyncIssueCode = typeof raw === 'string' && Object.hasOwn(fromFailure, raw)
    ? fromFailure[raw as UserDataFailure] : isSyncIssueCode(raw) ? raw : 'internal-error';
  if (!online && (code === 'network-unavailable' || code === 'timeout' || code === 'internal-error')) code = 'offline';
  return { code, ...issues[code] };
}

export function syncIssue(code: SyncIssueCode): SyncIssue {
  return { code, ...issues[code] };
}

/** Delay before an automatic retry: grows with each attempt and is capped. */
export function retryDelay(attempt: number, code?: SyncIssueCode) {
  const base = code === 'quota-exceeded' ? 15_000 : 2_000;
  const cap = code === 'quota-exceeded' ? 10 * 60_000 : 5 * 60_000;
  return Math.min(cap, base * 2 ** Math.max(0, Math.min(attempt, 12)));
}

/** Automatic retries of one failed queue operation before the user is asked. */
export const OPERATION_AUTO_RETRIES = 3;

export type SyncHealth = 'saved' | 'saving' | 'offline' | 'attention' | 'conflict' | 'reauth';

/** Collapse the worker status, connection issue and queue failures into one state for the UI. */
export function syncHealth(input: {
  status: 'saved' | 'syncing' | 'offline' | 'pending' | 'error' | 'conflict' | 'review';
  connection?: string;
  failures: ReadonlyArray<{ status: 'error' | 'conflict' | 'review'; code: string }>;
}): SyncHealth {
  const connection = input.connection ? classifySyncFailure(input.connection) : undefined;
  if (connection?.reauth || input.failures.some(({ code }) => classifySyncFailure(code).reauth)) return 'reauth';
  if (input.status === 'conflict' || input.status === 'review' ||
    input.failures.some(({ status }) => status === 'conflict' || status === 'review')) return 'conflict';
  if (input.failures.length || input.status === 'error') return 'attention';
  if (input.status === 'offline') return 'offline';
  if (input.status === 'syncing' || input.status === 'pending') return 'saving';
  return 'saved';
}
