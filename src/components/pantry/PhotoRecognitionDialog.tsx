// Restocking from photos of a fridge, shelves or fresh groceries: photos → recognition → review → confirmation.
// Photos are prepared in the browser (resized, EXIF and GPS removed) and sent only after explicit consent to the
// app's own server, which asks Gemini and does not store them. Nothing in the pantry changes before confirmation.
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, ImageUp, Loader2, Plus, RefreshCw, RotateCw, Trash2, TriangleAlert } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { formatPantryQuantity, PANTRY_UNITS, type PantryUnit } from '@/src/data/pantryStock';
import { localizePantryItem } from '@/src/data/translations';
import { foodKey } from '@/src/lib/food/normalize';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { pantryDate } from '@/src/lib/pantryDetails';
import type { PantryLot } from '@/src/lib/pantryLots';
import { MAX_PHOTOS, PHOTO_ISSUES, type PhotoIssue, type PhotoMode } from '@/src/lib/pantryPhotos/contract';
import { requestRecognition, type RecognitionError } from '@/src/lib/pantryPhotos/client';
import { checkPhotoFile, PhotoError, preparePhoto, type QualityHint, type Rotation, type SourceProblem } from '@/src/lib/pantryPhotos/prepare';
import {
  adjustedLot, buildPhotoLots, buildPhotoRows, rowProblem, withProduct, type PhotoRow, type ReviewReason, type RowAction,
} from '@/src/lib/pantryPhotos/review';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useCriticalAction } from '@/src/components/account/criticalMessages';
import { cn } from '@/src/lib/utils';

type Step = 'photos' | 'recognizing' | 'review' | 'result';
type Message = [string, string];
interface Shot { id: string; file: File; url: string; rotation: Rotation; hints: QualityHint[] }
interface SavedReview {
  version: 1; sessionId: string; mode: PhotoMode; rows: PhotoRow[]; issues: { photo: number; issue: PhotoIssue }[];
  photoCount: number; applied: string[]; savedAt: number;
}

const REVIEW_KEY = 'smakota-photo-review';
const REVIEW_TTL = 12 * 3600_000;
const field = 'min-h-11 w-full min-w-0 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';
const warn = 'text-xs font-medium text-[#8E4234] dark:text-[#F0A698]';
const pill = 'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-[#568362] focus-within:ring-offset-2';

const errorText: Record<RecognitionError | SourceProblem, Message> = {
  offline: ['Немає підключення до інтернету. Фото залишаться тут — спробуйте, коли з’єднання відновиться.', 'No internet connection. The photos stay here — try again when you are back online.'],
  auth: ['Увійдіть і підтвердьте електронну пошту, щоб розпізнавати продукти за фото.', 'Sign in and verify your email to recognise groceries from photos.'],
  'auth-service': ['Не вдалося перевірити вхід: сервіс авторизації не відповів. Запаси не змінено; спробуйте за хвилину.', 'Your sign-in could not be checked: the sign-in service did not answer. The pantry was not changed; try again in a minute.'],
  disabled: ['Розпізнавання за фото зараз вимкнене на сервері. Додайте продукти вручну або відскануйте чек.', 'Photo recognition is switched off on the server. Add groceries manually or scan a receipt.'],
  config: ['Розпізнавання за фото не налаштоване на сервері (ключ Gemini або доступ до сховища лімітів). Це не залежить від фото; повідомте код запиту власниці застосунку.', 'Photo recognition is not configured on the server (the Gemini key or access to the limit store). It does not depend on the photos; share the request code with the app owner.'],
  quota: ['Денний ліміт AI-запитів вичерпано (він спільний із помічником). Спробуйте завтра або додайте продукти вручну.', 'The daily AI request limit is used up (it is shared with the assistant). Try tomorrow or add groceries manually.'],
  rate: ['Попередній AI-запит ще виконується або був щойно. Зачекайте хвилину й повторіть.', 'A previous AI request is still running or has just finished. Wait a minute and try again.'],
  'quota-service': ['Сервіс AI-лімітів тимчасово недоступний, тому запит не надіслано до Gemini. Ліміт не витрачено; спробуйте за хвилину.', 'The AI limit service is temporarily unavailable, so nothing was sent to Gemini. No limit was used; try again in a minute.'],
  'provider-quota': ['Ліміт Gemini для застосунку тимчасово вичерпано. Спробуйте пізніше.', 'The app’s Gemini limit is used up for now. Try again later.'],
  'provider-unavailable': ['Gemini тимчасово недоступний або перевантажений. Фото залишаться тут — спробуйте за кілька хвилин.', 'Gemini is temporarily unavailable or overloaded. The photos stay here — try again in a few minutes.'],
  model: ['Модель Gemini відхилила запит із фото (модель недоступна або не підтримує такий запит). Це налаштування сервера; повідомте код запиту власниці застосунку.', 'The Gemini model rejected the photo request (the model is unavailable or does not support it). This is a server setting; share the request code with the app owner.'],
  response: ['Сервіс повернув відповідь, яку не вдалося перевірити. Запаси не змінено; спробуйте ще раз або зробіть менше фото.', 'The service returned an answer that could not be checked. The pantry was not changed; try again or use fewer photos.'],
  unavailable: ['Сервіс розпізнавання не відповів. Спробуйте ще раз.', 'The recognition service did not respond. Try again.'],
  server: ['Сервер застосунку повернув помилку замість відповіді. Спробуйте ще раз за хвилину.', 'The app server returned an error instead of an answer. Try again in a minute.'],
  connection: ['З’єднання з сервером перервалося до відповіді. Перевірте інтернет і повторіть — повторна спроба не витратить ще один запит, якщо сервер уже відповів.', 'The connection to the server dropped before the answer. Check the internet and retry — a retry does not use another request if the server already answered.'],
  timeout: ['Розпізнавання триває задовго. Спробуйте менше фото або повторіть — повторна спроба не витратить ще один запит, якщо сервер уже встиг відповісти.', 'Recognition took too long. Try fewer photos or retry — a retry does not use another request if the server already answered.'],
  blocked: ['Сервіс відмовився обробляти ці фото. Спробуйте інший знімок.', 'The service declined to process these photos. Try another shot.'],
  size: ['Фото завелике навіть після стиснення. Спробуйте інший знімок або менше фото.', 'The photo is too large even after compression. Try another shot or fewer photos.'],
  format: ['Файл не є коректним зображенням JPEG, PNG або WebP.', 'The file is not a valid JPEG, PNG or WebP image.'],
  dimensions: ['Розмір зображення не підтримується. Спробуйте інший знімок.', 'The image size is not supported. Try another shot.'],
  input: ['Запит не пройшов перевірку. Почніть заново.', 'The request did not pass validation. Start again.'],
  cancelled: ['Розпізнавання скасовано. Фото не збережено.', 'Recognition cancelled. The photos were not stored.'],
  type: ['Підтримуються фото JPEG, PNG або WebP.', 'Use a JPEG, PNG or WebP photo.'],
  empty: ['Файл порожній.', 'The file is empty.'],
  decode: ['Не вдалося відкрити зображення. Спробуйте інше фото.', 'The image could not be opened. Try another photo.'],
  small: ['Фото замале: потрібно щонайменше 240 пікселів по короткій стороні.', 'The photo is too small: at least 240 pixels on the short side.'],
};
const retryable: readonly RecognitionError[] = ['timeout', 'offline', 'unavailable', 'connection', 'server', 'provider-unavailable',
  'quota-service', 'auth-service'];
const reasonText: Record<ReviewReason, Message> = {
  uncertain: ['Розпізнано неточно', 'Recognised with doubt'],
  ambiguous: ['Кілька можливих продуктів — оберіть', 'Several possible products — choose one'],
  probable: ['Продукт каталогу підібрано приблизно', 'Catalog product is a likely match'],
  'not-in-catalog': ['Немає в каталозі — збережеться як власний продукт', 'Not in the catalog — saved as a custom item'],
  opened: ['Упаковку відкрито — залишок невідомий', 'Opened package — remaining amount unknown'],
  'unknown-quantity': ['Кількість не визначено', 'Amount not determined'],
  'expiry-read': ['Дату прочитано з упаковки — звірте з написом', 'Date read from the package — check it against the label'],
  'possible-duplicate': ['Можливо, той самий продукт, що й на іншому фото', 'Possibly the same item as on another photo'],
  'already-stocked': ['Уже є у ваших запасах', 'Already in your pantry'],
};
const issueText: Record<PhotoIssue, Message> = {
  blurry: ['фото розмите', 'the photo is blurry'], dark: ['замало світла', 'not enough light'],
  no_food: ['продуктів не знайдено', 'no groceries found'], partial: ['продукти видно частково', 'groceries are only partly visible'],
};

export function PhotoRecognitionDialog({ onClose, restoreFocus, onImported, onSignIn, onManual }: {
  onClose: () => void;
  restoreFocus: () => void;
  onImported: (count: number) => void;
  onSignIn: () => void;
  onManual: () => void;
}) {
  const { language, t } = useSettings();
  const { user, status } = useAuth();
  const { keyFor } = useUserDataScope();
  const { pantryLotGroups, importReceiptLots, savePantryLot } = useCart();
  const critical = useCriticalAction('purchase');
  const storageKey = keyFor(REVIEW_KEY);
  const saved = useMemo(() => readSaved(storageKey), [storageKey]);
  const [step, setStep] = useState<Step>(saved ? 'review' : 'photos');
  const [mode, setMode] = useState<PhotoMode>(saved?.mode ?? 'purchase');
  const [shots, setShots] = useState<Shot[]>([]);
  const [consent, setConsent] = useState(false);
  const [problemState, setProblemState] = useState<{ text: Message; id?: string } | null>(null);
  const problem = problemState?.text ?? null;
  const setProblem = (text: Message | null, id?: string) => setProblemState(text ? { text, id } : null);
  const [sessionId, setSessionId] = useState(saved?.sessionId ?? '');
  const [rows, setRows] = useState<PhotoRow[]>(saved?.rows ?? []);
  const [issues, setIssues] = useState(saved?.issues ?? []);
  const [photoCount, setPhotoCount] = useState(saved?.photoCount ?? 0);
  const [applied, setApplied] = useState<string[]>(saved?.applied ?? []);
  const [pending, setPending] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [result, setResult] = useState<{ added: PantryLot[]; adjusted: number } | null>(null);
  const requestId = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shotsRef = useRef(shots);
  shotsRef.current = shots;
  const today = pantryDate();
  const signedIn = status === 'authenticated' && user;

  useEffect(() => () => {
    abort.current?.abort();
    for (const shot of shotsRef.current) URL.revokeObjectURL(shot.url);
  }, []);
  useEffect(() => { heading.current?.focus(); }, [step]);
  // The review survives a closed dialog, a reload or a failed save in this tab, but never the photos themselves.
  useEffect(() => {
    if (step !== 'review' || !sessionId) return;
    const value: SavedReview = { version: 1, sessionId, mode, rows, issues, photoCount, applied, savedAt: Date.now() };
    try { sessionStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* Session storage is optional. */ }
  }, [step, sessionId, mode, rows, issues, photoCount, applied, storageKey]);

  const options = useMemo(() => HOME_PANTRY_ITEMS.map((item) => localizePantryItem(item, language))
    .sort((a, b) => a.label.localeCompare(b.label, language)), [language]);
  const labelOf = (id: string) => options.find((item) => item.id === id)?.label ?? id;
  const existing = useMemo(() => (row: Pick<PhotoRow, 'ingredientId' | 'name'>): readonly PantryLot[] => {
    if (row.ingredientId) return pantryLotGroups.get(row.ingredientId) ?? [];
    const name = foodKey(row.name);
    return name ? [...pantryLotGroups.values()].flat().filter((lot) => !lot.ingredientId && lot.name && foodKey(lot.name) === name) : [];
  }, [pantryLotGroups]);

  function resetRequest() { requestId.current = null; }

  async function addFiles(event: ChangeEvent<HTMLInputElement>, replace?: string) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    if (!files.length) return;
    setProblem(null);
    const room = MAX_PHOTOS - shots.length + (replace ? 1 : 0);
    if (files.length > room) setProblem([`Можна додати до ${MAX_PHOTOS} фото за раз.`, `You can add up to ${MAX_PHOTOS} photos at a time.`]);
    for (const file of files.slice(0, room)) {
      const issue = await checkPhotoFile(file);
      if (issue) { setProblem(errorText[issue]); continue; }
      let hints: QualityHint[] = [];
      try { hints = (await preparePhoto(file)).hints; } catch (error) {
        setProblem(errorText[error instanceof PhotoError ? error.reason : 'decode']);
        continue;
      }
      const shot: Shot = { id: newInventoryId(), file, url: URL.createObjectURL(file), rotation: 0, hints };
      setShots((current) => {
        if (replace) {
          const old = current.find((item) => item.id === replace);
          if (old) URL.revokeObjectURL(old.url);
          return current.map((item) => item.id === replace ? shot : item);
        }
        return current.length < MAX_PHOTOS ? [...current, shot] : current;
      });
      replace = undefined;
    }
    resetRequest();
  }

  function removeShot(id: string) {
    setShots((current) => {
      const old = current.find((item) => item.id === id);
      if (old) URL.revokeObjectURL(old.url);
      return current.filter((item) => item.id !== id);
    });
    resetRequest();
  }

  async function recognize() {
    if (!signedIn || !shots.length || !consent) return;
    setProblem(null);
    setStep('recognizing');
    const controller = new AbortController();
    abort.current = controller;
    try {
      const images = [];
      for (const shot of shots) images.push(await preparePhoto(shot.file, shot.rotation));
      if (controller.signal.aborted) return;
      requestId.current ??= crypto.randomUUID();
      let token: string;
      try { token = await user.getIdToken(); } catch {
        // Refreshing the Firebase ID token needs the network; without it the request cannot be signed.
        setProblem(errorText[typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'auth']);
        setStep('photos');
        return;
      }
      const outcome = await requestRecognition({ token, requestId: requestId.current, language, mode, signal: controller.signal,
        images: images.map(({ type, data }) => ({ type, data })) });
      if (controller.signal.aborted) return;
      if (!outcome.ok) {
        setProblem(errorText[outcome.error], outcome.requestId);
        // Keep the request id for errors where the server may already have answered or nothing was spent,
        // so a retry is served from the server's replay memory instead of a second model call.
        if (!retryable.includes(outcome.error)) resetRequest();
        setStep('photos');
        return;
      }
      const nextRows = buildPhotoRows(outcome.data, mode, existing);
      setSessionId(requestId.current);
      setRows(nextRows);
      setIssues(outcome.data.issues);
      setPhotoCount(images.length);
      setApplied([]);
      setDuplicate(false);
      if (!nextRows.length) {
        setProblem(['Продуктів на фото не знайдено. Сфотографуйте ближче, при доброму світлі, або додайте продукти вручну.', 'No groceries were found on the photos. Take a closer, well-lit photo or add groceries manually.']);
        resetRequest();
        setStep('photos');
        return;
      }
      setStep('review');
    } catch (error) {
      if (controller.signal.aborted) return;
      // Only photo preparation can throw here; requestRecognition reports its failures as values.
      setProblem(errorText[error instanceof PhotoError ? error.reason : 'decode']);
      setStep('photos');
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  }

  function cancelRecognition() {
    abort.current?.abort();
    abort.current = null;
    setProblem(errorText.cancelled);
    setStep('photos');
  }

  const update = (key: string, next: Partial<PhotoRow>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...next } : row));
  const active = rows.filter((row) => row.action === 'new' || row.action === 'adjust');
  const problems = new Map(rows.map((row) => [row.key, rowProblem(row, existing(row), today)]));
  const invalid = rows.filter((row) => problems.get(row.key));
  const newCount = rows.filter((row) => row.action === 'new').length;
  const adjustCount = rows.filter((row) => row.action === 'adjust' && !applied.includes(row.key)).length;
  const keepCount = rows.filter((row) => row.action === 'keep').length;

  async function confirm(again = false) {
    if (pending || !active.length || invalid.length || !sessionId) return;
    setPending(true);
    setProblem(null);
    try {
      const now = new Date();
      const lots = await buildPhotoLots(rows, sessionId, again ? newInventoryId() : '0', mode, today, now);
      if (lots.length) {
        critical.begin();
        const outcome = await importReceiptLots(lots);
        if (outcome === 'duplicate') { setDuplicate(true); return; }
        if (outcome !== 'saved') { setProblem(critical.explain()); return; }
      }
      // Corrections of existing lots: each is applied once, keeps the lot's dates and needs the lot unchanged since review.
      let adjusted = 0;
      const done = [...applied];
      for (const row of rows.filter((item) => item.action === 'adjust' && !done.includes(item.key))) {
        const lot = existing(row).find(({ id }) => id === row.adjustLotId);
        const next = lot && adjustedLot(lot, row, now);
        if (!lot || !next || !(await savePantryLot(next, lot))) {
          setApplied(done);
          setRows((current) => current.map((item) => item.action === 'new' ? { ...item, action: 'keep' } : item));
          setProblem(['Нові партії збережено, але одну наявну партію скоригувати не вдалося. Перевірте її у холодильнику.', 'New lots were saved, but one existing lot could not be corrected. Check it in the pantry.']);
          return;
        }
        done.push(row.key);
        adjusted++;
      }
      setApplied(done);
      setDuplicate(false);
      setResult({ added: lots, adjusted });
      try { sessionStorage.removeItem(storageKey); } catch { /* Optional. */ }
      setStep('result');
      onImported(lots.length + adjusted);
    } catch {
      setProblem(['Не вдалося зберегти продукти. Запаси не змінено; ваші виправлення збережено — спробуйте ще раз.', 'The groceries could not be saved. The pantry was not changed; your corrections are kept — try again.']);
    } finally {
      setPending(false);
    }
  }

  function restart() {
    for (const shot of shots) URL.revokeObjectURL(shot.url);
    setShots([]);
    setRows([]);
    setIssues([]);
    setSessionId('');
    setApplied([]);
    setResult(null);
    setDuplicate(false);
    setProblem(null);
    setConsent(false);
    resetRequest();
    try { sessionStorage.removeItem(storageKey); } catch { /* Optional. */ }
    setStep('photos');
  }

  const unitLabel = (unit: PantryUnit) => PANTRY_UNITS[unit][language];
  const productName = (row: PhotoRow) => row.ingredientId ? labelOf(row.ingredientId) : row.name;
  const lotText = (lot: PantryLot) => [
    lot.stock.quantity !== null ? `${formatPantryQuantity(lot.stock.quantity, language)} ${unitLabel(lot.stock.unit)}` : t('кількість невідома', 'amount unknown'),
    lot.expiresOn ? `${t('до', 'until')} ${lot.expiresOn}` : t('без терміну', 'no expiry'),
    lot.openedOn ? t('відкрито', 'opened') : null,
  ].filter(Boolean).join(' · ');

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) { abort.current?.abort(); onClose(); } }}>
      <DialogContent className="max-w-3xl max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-none"
        aria-describedby="photo-recognition-description"
        onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}
        onEscapeKeyDown={(event) => { if (pending) event.preventDefault(); }}>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          <div className="space-y-2 pr-12">
            <DialogTitle ref={heading} tabIndex={-1} className="focus:outline-none">{t('Продукти з фото', 'Groceries from photos')}</DialogTitle>
            <DialogDescription id="photo-recognition-description">
              {t('Фото → розпізнавання → перевірка → підтвердження. Запаси зміняться лише після вашого підтвердження.',
                'Photo → recognition → review → confirmation. Your pantry changes only after you confirm.')}
            </DialogDescription>
          </div>

          {problem && <p role="alert" className="rounded-xl bg-[#FBEDEA] px-3 py-2 text-sm text-[#8E4234] dark:bg-[#3A2522] dark:text-[#F0A698]">
            {t(...problem)}
            {problemState?.id && <span className="mt-1 block text-xs">{t('Код запиту', 'Request code')}: <span className="font-mono select-all">{problemState.id}</span></span>}
          </p>}

          {!signedIn && step === 'photos' && <div className="space-y-3 rounded-2xl bg-[#EDF4EE]/70 p-4 text-sm dark:bg-[#202A22]">
            <p>{t(...errorText.auth)}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={onSignIn}>{t('Відкрити профіль', 'Open profile')}</Button>
              <Button type="button" variant="outline" size="sm" onClick={onManual}>{t('Додати вручну', 'Add manually')}</Button>
            </div>
          </div>}

          {signedIn && step === 'photos' && <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">{t('Що на фото?', 'What is on the photos?')}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  ['purchase', ['Нові покупки', 'New purchases'], ['Кожен продукт стане новою окремою партією з сьогоднішньою датою.', 'Each product becomes a new separate lot dated today.']],
                  ['check', ['Перевірка холодильника', 'Fridge check'], ['Продукти, які вже є в запасах, за замовчуванням не змінюються.', 'Products already in the pantry stay unchanged by default.']],
                ] as const).map(([value, label, hint]) => (
                  <label key={value} className={cn('flex min-h-11 cursor-pointer gap-2 rounded-2xl border p-3 text-sm', mode === value ? 'border-[#568362] bg-[#EDF4EE] dark:border-[#82B38E] dark:bg-[#202A22]' : 'border-[#E3EAE4] dark:border-[#2A372D]')}>
                    <input type="radio" name="photo-mode" value={value} checked={mode === value} className="mt-0.5 size-4 accent-[#568362]"
                      onChange={() => { setMode(value); resetRequest(); }} />
                    <span><span className="block font-semibold">{t(label[0], label[1])}</span><span className="text-xs text-muted-foreground">{t(hint[0], hint[1])}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-wrap gap-2">
              <label className={cn(pill, 'bg-[#568362] text-white hover:bg-[#476F52]', shots.length >= MAX_PHOTOS && 'pointer-events-none opacity-50')}>
                <Camera className="size-4" aria-hidden="true" />{t('Сфотографувати', 'Take a photo')}
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" disabled={shots.length >= MAX_PHOTOS}
                  onChange={(event) => { void addFiles(event); }} />
              </label>
              <label className={cn(pill, 'border border-[#D2DDD4] hover:bg-[#EDF4EE] dark:border-[#3A4B3E] dark:hover:bg-[#202A22]', shots.length >= MAX_PHOTOS && 'pointer-events-none opacity-50')}>
                <ImageUp className="size-4" aria-hidden="true" />{t('Вибрати з галереї або файлу', 'Choose from gallery or file')}
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={shots.length >= MAX_PHOTOS}
                  data-testid="photo-files" onChange={(event) => { void addFiles(event); }} />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">{t(`До ${MAX_PHOTOS} фото одного холодильника чи покупок: JPEG, PNG або WebP до 25 МБ. Перед надсиланням фото зменшуємо до 1600 px і прибираємо метадані, зокрема геолокацію.`,
              `Up to ${MAX_PHOTOS} photos of one fridge or shopping haul: JPEG, PNG or WebP up to 25 MB. Before sending, photos are reduced to 1600 px and their metadata, including location, is removed.`)}</p>

            {shots.length > 0 && <ul className="grid gap-3 sm:grid-cols-3" aria-label={t('Вибрані фото', 'Selected photos')}>
              {shots.map((shot, index) => (
                <li key={shot.id} className="space-y-2 rounded-2xl border border-[#E3EAE4] p-2 dark:border-[#2A372D]">
                  <div className="flex h-36 items-center justify-center overflow-hidden rounded-xl bg-[#EDF4EE] dark:bg-[#202A22]">
                    <img src={shot.url} alt={t(`Фото ${index + 1}`, `Photo ${index + 1}`)} className="max-h-36 object-contain"
                      style={{ transform: `rotate(${shot.rotation}deg)` }} />
                  </div>
                  {shot.hints.length > 0 && <p className={warn}>{shot.hints.includes('dark') ? t('Замало світла — краще перезняти.', 'Too dark — consider retaking.')
                    : t('Фото схоже на розмите — краще перезняти.', 'The photo looks blurry — consider retaking.')}</p>}
                  <div className="flex flex-wrap gap-1">
                    <Button type="button" variant="outline" size="sm" className="h-10 px-2" aria-label={t(`Повернути фото ${index + 1}`, `Rotate photo ${index + 1}`)}
                      onClick={() => { setShots((current) => current.map((item) => item.id === shot.id ? { ...item, rotation: ((item.rotation + 90) % 360) as Rotation } : item)); resetRequest(); }}>
                      <RotateCw className="size-4" aria-hidden="true" />
                    </Button>
                    <label className="inline-flex h-10 cursor-pointer items-center rounded-md border border-[#D2DDD4] px-2 text-xs font-semibold focus-within:ring-2 focus-within:ring-[#568362] dark:border-[#3A4B3E]">
                      <RefreshCw className="mr-1 size-4" aria-hidden="true" />{t('Замінити', 'Replace')}
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={t(`Замінити фото ${index + 1}`, `Replace photo ${index + 1}`)}
                        onChange={(event) => { void addFiles(event, shot.id); }} />
                    </label>
                    <Button type="button" variant="ghost" size="sm" className="h-10 px-2" aria-label={t(`Видалити фото ${index + 1}`, `Remove photo ${index + 1}`)}
                      onClick={() => removeShot(shot.id)}>
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>}

            {shots.length > 0 && <div className="space-y-2 rounded-2xl border border-[#E0B85C] bg-[#FBF1D9]/70 p-3 text-sm text-[#5E4512] dark:border-[#8A6D2C] dark:bg-[#3D3321] dark:text-[#F3DC9E]">
              <p>{t('Для розпізнавання фото буде надіслано на сервер «Смакоти» і далі до Google Gemini. Обробка не локальна. Ми не зберігаємо фото, не записуємо їх у журнали й не передаємо дані профілю; запит враховується в денному ліміті AI.',
                'To recognise groceries the photos are sent to Smakota’s server and on to Google Gemini. Processing is not local. We do not store the photos, write them to logs or send profile data; the request counts toward your daily AI limit.')}</p>
              <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
                <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="size-5 accent-[#568362]" />
                {t('Погоджуюся надіслати ці фото для розпізнавання', 'I agree to send these photos for recognition')}
              </label>
            </div>}
          </div>}

          {step === 'recognizing' && <div className="space-y-3" aria-live="polite">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />{t('Розпізнаємо продукти… Зазвичай це до 20 секунд.', 'Recognising groceries… This usually takes up to 20 seconds.')}
            </p>
            <progress className="h-2 w-full accent-[#568362]" aria-label={t('Хід розпізнавання', 'Recognition progress')} />
            <Button type="button" variant="outline" size="sm" onClick={cancelRecognition}>{t('Скасувати', 'Cancel')}</Button>
          </div>}

          {step === 'review' && <div className="space-y-4">
            <p className="text-sm">{t(`Знайдено позицій: ${rows.length}. Перевірте назви, продукти каталогу й кількості. Терміни придатності не визначаємо за виглядом — лише читаємо з упаковки.`,
              `Items found: ${rows.length}. Check names, catalog products and amounts. Expiry is never judged from appearance — only read from a package.`)}</p>
            {issues.length > 0 && <p className={warn}>{issues.map(({ photo, issue }) => t(`Фото ${photo + 1}: ${issueText[issue][0]}`, `Photo ${photo + 1}: ${issueText[issue][1]}`)).join('; ')}.</p>}
            <ul className="space-y-3" aria-label={t('Розпізнані продукти', 'Recognised groceries')}>
              {rows.map((row) => {
                const lots = existing(row);
                const label = row.name || t('Нова позиція', 'New item');
                const issue = problems.get(row.key);
                const checking = mode === 'check' && lots.length > 0;
                const done = applied.includes(row.key);
                return (
                  <li key={row.key} className={cn('space-y-2 rounded-2xl border p-3 text-sm', row.action === 'new' || row.action === 'adjust' ? 'border-[#9AC9A6] dark:border-[#3E6447]' : 'border-[#E3EAE4] dark:border-[#2A372D]')}>
                    <div className="flex items-start gap-2">
                      {!checking && <input type="checkbox" checked={row.action === 'new'} disabled={done}
                        onChange={(event) => update(row.key, { action: event.target.checked ? 'new' : 'skip' })}
                        className="mt-3 size-5 shrink-0 accent-[#568362]" aria-label={t(`Додати до запасів · ${label}`, `Add to pantry · ${label}`)} />}
                      <div className="min-w-0 flex-1 space-y-2">
                        {row.reasons.length > 0 && <p className="inline-flex items-center gap-1 rounded-full bg-[#FBF1D9] px-2 py-0.5 text-xs font-semibold text-[#5E4512] dark:bg-[#3D3321] dark:text-[#F3DC9E]">
                          <TriangleAlert className="size-3.5" aria-hidden="true" />{t('Потребує перевірки', 'Needs review')}
                        </p>}
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="block">
                            <span className="block pb-1 text-xs text-muted-foreground">{t('Назва', 'Name')}</span>
                            <input value={row.name} maxLength={160} className={field} aria-label={t(`Назва · ${label}`, `Name · ${label}`)}
                              onChange={(event) => update(row.key, { name: event.target.value })} />
                          </label>
                          <label className="block">
                            <span className="block pb-1 text-xs text-muted-foreground">{t('Продукт у каталозі', 'Catalog product')}</span>
                            <select value={row.ingredientId ?? ''} className={field} aria-label={t(`Продукт у каталозі · ${label}`, `Catalog product · ${label}`)}
                              onChange={(event) => setRows((current) => current.map((item) => item.key === row.key ? withProduct(item, event.target.value || null, mode, existing) : item))}>
                              <option value="">{t('Власний продукт (без прив’язки)', 'Custom item (not linked)')}</option>
                              {row.candidates.length > 0 && <optgroup label={t('Схожі продукти', 'Likely matches')}>
                                {row.candidates.map((item) => <option key={item.ingredientId} value={item.ingredientId}>{language === 'uk' ? item.label : item.labelEn}</option>)}
                              </optgroup>}
                              <optgroup label={t('Усі продукти', 'All ingredients')}>
                                {options.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                              </optgroup>
                            </select>
                          </label>
                        </div>
                        {checking && <div className="space-y-2 rounded-xl bg-[#EDF4EE]/70 p-2 dark:bg-[#202A22]">
                          <p className="text-xs font-semibold">{t('У запасах:', 'In the pantry:')} {lots.map(lotText).join('; ')}</p>
                          <select value={row.action} className={field} disabled={done} aria-label={t(`Що зробити · ${label}`, `What to do · ${label}`)}
                            onChange={(event) => update(row.key, { action: event.target.value as RowAction, adjustLotId: row.adjustLotId || lots[0]?.id || '' })}>
                            <option value="keep">{t('Залишити наявний запас без змін', 'Keep the current stock unchanged')}</option>
                            <option value="new">{t('Додати нову партію', 'Add a new lot')}</option>
                            <option value="adjust">{t('Скоригувати наявну партію', 'Correct an existing lot')}</option>
                            <option value="skip">{t('Пропустити', 'Skip')}</option>
                          </select>
                          {row.action === 'adjust' && <div className="grid grid-cols-2 gap-2">
                            <select value={row.adjustLotId} className={field} disabled={done} aria-label={t(`Партія · ${label}`, `Lot · ${label}`)}
                              onChange={(event) => update(row.key, { adjustLotId: event.target.value })}>
                              {lots.map((lot) => <option key={lot.id} value={lot.id}>{lotText(lot)}</option>)}
                            </select>
                            <input type="number" min="0" step="any" inputMode="decimal" value={row.adjustQuantity} className={field} disabled={done}
                              aria-label={t(`Новий залишок · ${label}`, `New amount · ${label}`)} placeholder={t('Новий залишок', 'New amount')}
                              onChange={(event) => update(row.key, { adjustQuantity: event.target.value })} />
                            <p className="col-span-2 text-xs text-muted-foreground">{t('Змінюється лише кількість у вибраній партії; її термін придатності та дати залишаються.', 'Only the amount of the chosen lot changes; its expiry and dates stay.')}</p>
                          </div>}
                          {done && <p className="text-xs font-semibold text-[#386342] dark:text-[#9AC9A6]">{t('Партію вже скориговано.', 'The lot is already corrected.')}</p>}
                        </div>}
                        {row.action === 'new' && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <input type="number" min="0" step="any" inputMode="decimal" value={row.quantity} className={field}
                            aria-label={t(`Кількість · ${label}`, `Quantity · ${label}`)} placeholder={t('Невідомо', 'Unknown')}
                            onChange={(event) => update(row.key, { quantity: event.target.value })} />
                          <select value={row.unit} className={field} aria-label={t(`Одиниця · ${label}`, `Unit · ${label}`)}
                            onChange={(event) => update(row.key, { unit: event.target.value as PantryUnit | '', ...(event.target.value ? {} : { quantity: '' }) })}>
                            <option value="">{t('Невідомо', 'Unknown')}</option>
                            {(Object.keys(PANTRY_UNITS) as PantryUnit[]).map((unit) => <option key={unit} value={unit}>{unitLabel(unit)}</option>)}
                          </select>
                          <label className="block">
                            <span className="block pb-1 text-xs text-muted-foreground">{t('Придатний до', 'Best before')}</span>
                            <input type="date" min="2000-01-01" max="2099-12-31" value={row.expiresOn} className={field}
                              aria-label={t(`Термін придатності · ${label}`, `Expiry date · ${label}`)} onChange={(event) => update(row.key, { expiresOn: event.target.value })} />
                          </label>
                          <label className="block">
                            <span className="block pb-1 text-xs text-muted-foreground">{t('Відкрито', 'Opened')}</span>
                            <input type="date" min="2000-01-01" max={today} value={row.openedOn} className={field}
                              aria-label={t(`Дата відкриття · ${label}`, `Opened on · ${label}`)} onChange={(event) => update(row.key, { openedOn: event.target.value })} />
                          </label>
                        </div>}
                        {row.reasons.length > 0 && <ul className={cn(warn, 'list-disc space-y-0.5 pl-4')}>
                          {row.reasons.map((reason) => <li key={reason}>{t(...reasonText[reason])}
                            {reason === 'opened' && row.packageHint ? t(` (на упаковці: ${row.packageHint})`, ` (package: ${row.packageHint})`) : ''}</li>)}
                        </ul>}
                        {row.alternatives.length > 0 && <p className="text-xs text-muted-foreground">{t('Можливо також:', 'Could also be:')} {row.alternatives.join(', ')}</p>}
                        {row.seenName !== row.name && row.seenName && <p className="text-xs text-muted-foreground">{t('Розпізнано як:', 'Recognised as:')} {row.seenName}</p>}
                        {issue && <p className={warn}>{issue === 'adjust' ? t('Оберіть партію й новий залишок.', 'Choose a lot and a new amount.')
                          : issue === 'unit' ? t('Оберіть одиницю або залиште кількість невідомою.', 'Choose a unit or leave the amount unknown.')
                            : issue === 'quantity' ? t('Кількість має бути більшою за нуль.', 'The amount must be above zero.')
                              : issue === 'opened' ? t('Дата відкриття не може бути в майбутньому.', 'The opening date cannot be in the future.')
                                : issue === 'expiry' ? t('Перевірте дату.', 'Check the date.') : t('Вкажіть продукт або назву.', 'Enter a product or a name.')}</p>}
                      </div>
                      <Button type="button" variant="ghost" size="sm" className="px-2" disabled={done} aria-label={t(`Видалити позицію · ${label}`, `Remove item · ${label}`)}
                        onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((current) => [...current, {
              key: `manual-${newInventoryId()}`, name: '', seenName: '', ingredientId: null, candidates: [], match: 'none', category: 'other',
              certainty: 'clear', alternatives: [], photos: [], quantity: '', unit: '', packageHint: null, expiresOn: '', openedOn: '',
              opened: null, action: 'new', adjustLotId: '', adjustQuantity: '', duplicateOf: null, reasons: [],
            }])}>
              <Plus className="size-4" aria-hidden="true" />{t('Додати пропущений продукт', 'Add a missed item')}
            </Button>
            <p role="status" className="rounded-2xl bg-[#EDF4EE]/70 p-3 text-sm dark:bg-[#202A22]">
              {t(`Буде створено нових партій: ${newCount}. Скориговано наявних: ${adjustCount}. Без змін: ${keepCount}.`,
                `New lots: ${newCount}. Existing lots corrected: ${adjustCount}. Unchanged: ${keepCount}.`)}
              {' '}{t('Продукти, яких не видно на фото, не видаляються; наявні терміни придатності не перезаписуються.',
                'Products not visible on the photos are not removed; existing expiry dates are never overwritten.')}
              {mode === 'purchase' && newCount > 0 && <> {t(`Дата покупки нових партій: ${today}.`, `Purchase date of new lots: ${today}.`)}</>}
            </p>
            {duplicate && <div role="alert" className="space-y-2 rounded-xl bg-[#FFF4DC] p-3 text-sm text-[#6B4E12] dark:bg-[#3A3220] dark:text-[#F1D58F]">
              <p>{t('Цей результат розпізнавання вже додано до запасів. Повторне додавання створить ще одну копію.', 'This recognition result was already added to the pantry. Adding it again creates another copy.')}</p>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => { void confirm(true); }}>{t('Все одно додати ще раз', 'Add again anyway')}</Button>
            </div>}
          </div>}

          {step === 'result' && result && <div className="space-y-3" role="status">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#386342] dark:text-[#9AC9A6]">
              <Check className="size-4" aria-hidden="true" />
              {t(`Додано нових партій: ${result.added.length}. Скориговано: ${result.adjusted}.`, `New lots added: ${result.added.length}. Corrected: ${result.adjusted}.`)}
            </p>
            <ul className="list-disc pl-5 text-sm">
              {result.added.map((lot) => <li key={lot.id}>{lot.ingredientId ? labelOf(lot.ingredientId) : lot.name} · {lotText(lot)}</li>)}
            </ul>
          </div>}
        </div>

        <div className="shrink-0 border-t border-[#E3EAE4] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-[#2A372D] sm:px-6">
          <div className="flex flex-wrap justify-end gap-2">
            {step === 'photos' && <>
              <Button type="button" variant="outline" size="sm" onClick={onClose}>{t('Закрити', 'Close')}</Button>
              {signedIn && <Button type="button" size="sm" disabled={!shots.length || !consent} onClick={() => { void recognize(); }}>
                {t('Розпізнати продукти', 'Recognise groceries')}
              </Button>}
            </>}
            {step === 'review' && <>
              {invalid.length > 0 && <p className={cn(warn, 'mr-auto self-center')}>{t('Виправте позначені позиції.', 'Fix the marked items.')}</p>}
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={restart}>{t('Почати заново', 'Start over')}</Button>
              <Button type="button" size="sm" disabled={pending || duplicate || !active.length || invalid.length > 0} onClick={() => { void confirm(); }}>
                {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {t(`Підтвердити (${active.length})`, `Confirm (${active.length})`)}
              </Button>
            </>}
            {step === 'result' && <>
              <Button type="button" variant="outline" size="sm" onClick={restart}>{t('Ще фото', 'More photos')}</Button>
              <Button type="button" size="sm" onClick={onClose}>{t('Готово', 'Done')}</Button>
            </>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function readSaved(key: string): SavedReview | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null') as SavedReview | null;
    if (!value || value.version !== 1 || typeof value.sessionId !== 'string' || !/^[a-f0-9-]{36}$/.test(value.sessionId) ||
        (value.mode !== 'purchase' && value.mode !== 'check') || !Array.isArray(value.rows) || !value.rows.length ||
        Date.now() - value.savedAt > REVIEW_TTL) return null;
    const issues = Array.isArray(value.issues) ? value.issues.filter(({ issue }) => PHOTO_ISSUES.includes(issue)) : [];
    return { ...value, issues, applied: Array.isArray(value.applied) ? value.applied : [] };
  } catch {
    return null;
  }
}
