// «Сканувати чек»: photo or pasted text -> local recognition -> review -> confirmation -> result.
// Nothing changes in the pantry until the user confirms. The photo stays in this browser tab (an object URL)
// and is processed on the device; it is never uploaded or stored. Prices are shown for checking only
// and are not saved or used for the shared price catalog.
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, ClipboardPaste, ImageUp, Loader2, Plus, RotateCcw, RotateCw, Trash2, TriangleAlert } from 'lucide-react';
import { useCart } from '@/src/context/CartContext';
import { useSettings } from '@/src/context/SettingsContext';
import { HOME_PANTRY_ITEMS } from '@/src/data/planner';
import { formatPantryQuantity, PANTRY_UNITS, type PantryUnit } from '@/src/data/pantryStock';
import { localizePantryItem } from '@/src/data/translations';
import { isPantryDate, pantryDate } from '@/src/lib/pantryDetails';
import { normalizeStock } from '@/src/lib/measurementUnits';
import { searchPantryItems } from '@/src/lib/pantryCatalog';
import type { PantryLot } from '@/src/lib/pantryLots';
import { parseReceiptText, type ParsedReceipt, type ReceiptField } from '@/src/lib/receipts/parse';
import { RECEIPT_OCR_REVIEW_THRESHOLD, preselectReceiptLine, receiptReviewMatch, receiptStock, type ReceiptCandidate, type ReceiptMatchKind } from '@/src/lib/receipts/match';
import { buildReceiptLots, isValidReceiptDraft, receiptAcquiredOn, receiptFingerprint, type ReceiptImportDraft } from '@/src/lib/receipts/importPlan';
import { checkReceiptImage, OcrError, recognizeReceiptImage, type OcrProfile, type OcrProgress, type Rotation } from '@/src/lib/receipts/ocr';
import { newInventoryId } from '@/src/lib/inventoryTransactions';
import { Button } from '@/src/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/src/components/ui/dialog';
import { useCriticalAction } from '@/src/components/account/criticalMessages';
import { cn } from '@/src/lib/utils';

type Step = 'upload' | 'recognizing' | 'review' | 'confirm' | 'result';
const STEPS: readonly Step[] = ['upload', 'recognizing', 'review', 'confirm', 'result'];

// The caller supplies this only when the authorized server transport is available. The adapter
// validates the route's structured response and converts it to the shared review contract.
export type ReceiptAiRecognition = (request: {
  photo: File;
  language: 'uk' | 'en';
  rotation: Rotation;
  signal: AbortSignal;
  onProgress: (progress: OcrProgress) => void;
}) => Promise<ParsedReceipt>;

type ReviewPass = { profile: OcrProfile; source: 'local' | 'ai'; compare: boolean };

interface Row {
  key: string;
  manual: boolean;
  selected: boolean;
  name: string;
  printedName: string;
  ingredientId: string | null;
  candidates: ReceiptCandidate[];
  match: ReceiptMatchKind;
  quantity: string;
  unknownQuantity: boolean;
  lowConfidence: boolean;
  unit: PantryUnit;
  total: string;
  expiresOn: string;
  uncertain: ReceiptField[];
}

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-[#D2DDD4] bg-[#FDFCFA] px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#568362] dark:border-[#3A4B3E] dark:bg-[#202A22]';
const warn = 'text-xs font-medium text-[#8E4234] dark:text-[#F0A698]';
const money = (value: number | null) => value === null ? '' : value.toFixed(2);
const number = (text: string) => Number(text.trim().replace(',', '.'));

function rowsFrom(receipt: ParsedReceipt): Row[] {
  return receipt.lines.map((line) => {
    const match = receiptReviewMatch(line);
    const stock = receiptStock(line);
    const uncertain = [...line.uncertain];
    if (!stock && !uncertain.includes('quantity')) uncertain.push('quantity');
    return {
      key: line.key, manual: false, name: line.name, printedName: line.name,
      selected: preselectReceiptLine(line, match),
      ingredientId: match.ingredientId, candidates: match.candidates, match: match.kind,
      quantity: stock ? String(stock.quantity) : '', unit: stock?.unit ?? 'pcs',
      unknownQuantity: false, lowConfidence: match.lowConfidence,
      total: money(line.total === null ? null : line.total - (line.discount ?? 0)),
      expiresOn: '', uncertain,
    };
  });
}

function draftOf(row: Row): ReceiptImportDraft {
  return { ingredientId: row.ingredientId, name: row.name.trim(), quantity: row.unknownQuantity ? null : number(row.quantity),
    unit: row.unknownQuantity ? null : row.unit, expiresOn: row.expiresOn || null };
}

export function ReceiptScannerDialog({ onClose, restoreFocus, onImported, recognizeWithAi }: {
  onClose: () => void;
  restoreFocus: () => void;
  onImported: (count: number) => void;
  recognizeWithAi?: ReceiptAiRecognition;
}) {
  const { language, t } = useSettings();
  const { pantryLotGroups, importReceiptLots } = useCart();
  const critical = useCriticalAction('purchase');
  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [pasted, setPasted] = useState('');
  const [problem, setProblem] = useState<[string, string] | null>(null);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [receipt, setReceipt] = useState<ParsedReceipt | null>(null);
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [profile, setProfile] = useState<OcrProfile>('document');
  const [attempted, setAttempted] = useState(false);
  const [retryResult, setRetryResult] = useState<{ receipt: ParsedReceipt; confidence: number | null; pass: ReviewPass } | null>(null);
  const [aiConsent, setAiConsent] = useState(false);
  const [aiDraft, setAiDraft] = useState(false);
  const [search, setSearch] = useState<{ key: string; query: string } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [purchasedOn, setPurchasedOn] = useState('');
  const [pending, setPending] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [imported, setImported] = useState<PantryLot[]>([]);
  const abort = useRef<AbortController | null>(null);
  const confirming = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const today = pantryDate();

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => { heading.current?.focus(); }, [step]);

  const options = useMemo(() => HOME_PANTRY_ITEMS.map((item) => localizePantryItem(item, language))
    .sort((a, b) => a.label.localeCompare(b.label, language)), [language]);
  const labelOf = (id: string) => options.find((item) => item.id === id)?.label ?? id;
  const searchQuery = search?.query ?? '';
  const matches = useMemo(() => searchQuery.trim() ? searchPantryItems(searchQuery).slice(0, 30)
    .map((item) => localizePantryItem(item, language)) : [], [searchQuery, language]);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    event.target.value = '';
    if (!next) return;
    const issue = checkReceiptImage(next);
    if (issue) {
      setProblem(issue === 'type' ? ['Підтримуються фото JPEG, PNG або WebP.', 'Use a JPEG, PNG or WebP photo.']
        : issue === 'size' ? ['Файл завеликий: максимум 15 МБ.', 'The file is too large: 15 MB at most.']
          : ['Файл порожній.', 'The file is empty.']);
      return;
    }
    setProblem(null);
    setFile(next);
    setRotation(0);
    setAttempted(false);
    setPreview(URL.createObjectURL(next));
  }

  function adopt(parsed: ParsedReceipt, confidence: number | null, pass?: ReviewPass) {
    const isAi = pass?.source === 'ai';
    setReceipt(parsed);
    setOcrConfidence(confidence);
    setAiDraft(isAi);
    if (pass?.source === 'local') setProfile(pass.profile);
    const nextRows = rowsFrom(parsed);
    setRows(isAi ? nextRows.map((row) => ({ ...row, selected: false })) : nextRows);
    setPurchasedOn(receiptAcquiredOn(parsed.purchasedOn, today) ?? '');
    setProblem(null);
    setRetryResult(null);
    setSearch(null);
    setStep('review');
  }

  function review(parsed: ParsedReceipt, confidence: number | null, pass?: ReviewPass) {
    if (!parsed.lines.length) {
      setProblem(!pass
        ? ['У тексті не знайдено покупок. Перевірте, що вставлено рядки товарів із сумами.', 'No purchases were found in the text. Make sure it contains item lines with amounts.']
        : ['На фото не вдалося знайти покупки. Сфотографуйте чек ближче, рівно й при доброму світлі або вставте текст.', 'No purchases were found in the photo. Take a closer, straight, well-lit photo or paste the text.']);
      setStep(pass?.compare ? 'review' : 'upload');
      return;
    }
    if (pass?.compare) {
      setRetryResult({ receipt: parsed, confidence, pass });
      setStep('review');
    } else adopt(parsed, confidence, pass);
  }

  async function recognize(nextProfile: OcrProfile = 'document', source: ReviewPass['source'] = 'local') {
    if (!file || abort.current) return;
    if (source === 'ai' && (!recognizeWithAi || !aiConsent)) return;
    const pass = { profile: nextProfile, source, compare: receipt !== null };
    setAiConsent(false);
    setProblem(null);
    setRetryResult(null);
    setAttempted(true);
    setProgress({ stage: 'preparing', progress: 0 });
    setStep('recognizing');
    const controller = new AbortController();
    abort.current = controller;
    try {
      const onProgress = (next: OcrProgress) => { if (!controller.signal.aborted) setProgress(next); };
      if (source === 'ai' && recognizeWithAi) {
        const parsed = await recognizeWithAi({ photo: file, language, rotation, signal: controller.signal, onProgress });
        if (!controller.signal.aborted) review(parsed, null, pass);
        return;
      }
      const result = await recognizeReceiptImage(file, { rotation, profile: nextProfile, signal: controller.signal, onProgress });
      const lines = result.lines.length ? result.lines : result.text.split(/\r?\n/u)
        .map((text) => ({ text, confidence: result.confidence }));
      if (!controller.signal.aborted) review(parseReceiptText(lines), result.confidence, pass);
    } catch (error) {
      if (controller.signal.aborted) return;
      const reason = error instanceof OcrError ? error.reason : 'engine';
      setProblem(source === 'ai' ? ['ШІ-розпізнавання недоступне. Можна продовжити локальну перевірку.', 'AI recognition is unavailable. You can continue the local review.']
        : reason === 'blocked' ? ['Розпізнавання фото вимкнене налаштуваннями безпеки цього сайту. Вставте текст чека — він обробляється так само.', 'Photo recognition is switched off by this site’s security settings. Paste the receipt text instead — it is processed the same way.']
        : reason === 'image' ? ['Не вдалося відкрити зображення. Спробуйте інше фото.', 'The image could not be opened. Try another photo.']
        : reason === 'empty' ? ['На фото не знайдено тексту. Сфотографуйте чек ближче або поверніть зображення.', 'No text was found. Take a closer photo or rotate the image.']
          : ['Не вдалося запустити розпізнавання на цьому пристрої. Перевірте з’єднання для першого завантаження або вставте текст чека.', 'Recognition could not start on this device. Check the connection for the first download or paste the receipt text.']);
      setStep(pass.compare ? 'review' : 'upload');
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  }

  function cancelRecognition() {
    abort.current?.abort();
    abort.current = null;
    setProblem(['Розпізнавання скасовано.', 'Recognition cancelled.']);
    setStep(receipt ? 'review' : 'upload');
  }

  const update = (key: string, next: Partial<Row>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...next } : row));
  const food = rows.filter((row) => row.match !== 'non-food');
  const nonFood = rows.filter((row) => row.match === 'non-food');
  const selected = food.filter((row) => row.selected);
  const invalid = selected.filter((row) => !isValidReceiptDraft(draftOf(row)));
  const dateInvalid = purchasedOn !== '' && (!isPantryDate(purchasedOn) || purchasedOn > today);

  function unitConflict(row: Row) {
    if (!row.ingredientId || row.unknownQuantity || row.quantity === '') return null;
    const lots = pantryLotGroups.get(row.ingredientId)?.filter((lot) => !lot.depleted && lot.stock.quantity !== null) ?? [];
    const base = normalizeStock(1, row.unit).unit;
    const other = lots.find((lot) => normalizeStock(1, lot.stock.unit!).unit !== base);
    return other ? PANTRY_UNITS[other.stock.unit!][language] : null;
  }

  async function confirm(again = false) {
    if (confirming.current || !receipt || !selected.length || invalid.length || dateInvalid) return;
    confirming.current = true;
    setPending(true);
    setProblem(null);
    try {
      const fingerprint = await receiptFingerprint(receipt);
      const lots = await buildReceiptLots(selected.map(draftOf), fingerprint, again ? newInventoryId() : '0', purchasedOn || null, new Date());
      critical.begin();
      const outcome = await importReceiptLots(lots);
      if (outcome === 'duplicate') setDuplicate(true);
      else if (outcome === 'saved') {
        setDuplicate(false);
        setImported(lots);
        setStep('result');
        onImported(lots.length);
      } else setProblem(critical.explain());
    } catch {
      setProblem(['Не вдалося зберегти покупки. Запаси не змінено; спробуйте ще раз.', 'The purchases could not be saved. The pantry was not changed; try again.']);
    } finally {
      confirming.current = false;
      setPending(false);
    }
  }

  function restart() {
    setFile(null);
    setPreview(null);
    setPasted('');
    setReceipt(null);
    setRows([]);
    setImported([]);
    setDuplicate(false);
    setRetryResult(null);
    setSearch(null);
    setProfile('document');
    setAttempted(false);
    setAiDraft(false);
    setAiConsent(false);
    setProblem(null);
    setStep('upload');
  }

  const stepLabels: Record<Step, [string, string]> = {
    upload: ['Завантаження', 'Upload'], recognizing: ['Розпізнавання', 'Recognition'], review: ['Перевірка', 'Review'],
    confirm: ['Підтвердження', 'Confirmation'], result: ['Результат', 'Result'],
  };
  const fieldNames: Record<ReceiptField, [string, string]> = {
    name: ['назву', 'name'], quantity: ['кількість', 'quantity'], unitPrice: ['ціну', 'price'], total: ['суму', 'amount'], package: ['фасування', 'pack size'],
  };
  const unknownAmount = t('Кількість невідома', 'Quantity unknown');
  const amount = (row: Pick<Row, 'quantity' | 'unit' | 'unknownQuantity'>) => row.unknownQuantity ? unknownAmount
    : `${formatPantryQuantity(number(row.quantity), language)} ${PANTRY_UNITS[row.unit][language]}`;
  const productName = (row: Row) => row.ingredientId ? labelOf(row.ingredientId) : row.name;
  const canOfferAi = recognizeWithAi && file && attempted && !retryResult &&
    (step === 'upload' || (step === 'review' && !aiDraft && (problem || receipt?.warnings.includes('total-mismatch') || rows.some((row) => row.lowConfidence))));

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="max-w-3xl" aria-describedby="receipt-scanner-description"
        onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}
        onEscapeKeyDown={(event) => { if (pending) event.preventDefault(); }}>
        <div className="min-h-0 space-y-4 overflow-y-auto p-4 sm:p-6">
          <div className="space-y-2 pr-12">
            <DialogTitle ref={heading} tabIndex={-1} className="focus:outline-none">{t('Сканувати чек', 'Scan a receipt')}</DialogTitle>
            <DialogDescription id="receipt-scanner-description">
              {recognizeWithAi ? t('Локальне розпізнавання обробляє фото на цьому пристрої. Надіслати його для ШІ-розпізнавання можна лише за вашою згодою.',
                'Local recognition processes the photo on your device. Sending it for AI recognition requires your consent.')
                : t('Фото обробляється лише на цьому пристрої: його не надсилаємо й не зберігаємо. Запаси зміняться тільки після вашого підтвердження.',
                'The photo is processed only on this device: it is not uploaded or stored. Your pantry changes only after you confirm.')}
            </DialogDescription>
          </div>
          <ol className="flex flex-wrap gap-1.5 text-xs" aria-label={t('Кроки', 'Steps')}>
            {STEPS.map((item, index) => (
              <li key={item} aria-current={item === step ? 'step' : undefined}
                className={cn('rounded-full px-2.5 py-1', item === step ? 'bg-[#568362] font-semibold text-white'
                  : STEPS.indexOf(step) > index ? 'bg-[#EDF4EE] text-[#386342] dark:bg-[#202A22] dark:text-[#9AC9A6]' : 'bg-[#F1F4F1] text-[#5C695F] dark:bg-[#29362C] dark:text-[#A9B8AC]')}>
                {index + 1}. {t(...stepLabels[item])}
              </li>
            ))}
          </ol>

          {problem && <p role="alert" className="rounded-xl bg-[#FBEDEA] px-3 py-2 text-sm text-[#8E4234] dark:bg-[#3A2522] dark:text-[#F0A698]">{t(...problem)}</p>}

          {canOfferAi && (aiConsent ? <section className="space-y-2 rounded-2xl border border-[#D2DDD4] p-3 text-sm dark:border-[#3A4B3E]">
            <p>{t('Ваше фото буде надіслано на ШІ-розпізнавання. Запит використає AI-квоту. Перевірте, чи на фото немає даних, якими ви не хочете ділитися.',
              'Your photo will be sent for AI recognition. This uses your AI quota. Check the photo for information you do not want to share.')}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAiConsent(false)}>{t('Продовжити локально', 'Continue locally')}</Button>
              <Button type="button" size="sm" onClick={() => { void recognize('document', 'ai'); }}>{t('Погоджуюсь надіслати фото', 'I agree to send the photo')}</Button>
            </div>
          </section> : <Button type="button" variant="outline" size="sm" onClick={() => setAiConsent(true)}>
            {t('Спробувати розпізнавання за допомогою ШІ', 'Try AI recognition')}
          </Button>)}

          {step === 'upload' && <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#568362] px-4 text-sm font-semibold text-white focus-within:ring-2 focus-within:ring-[#568362] focus-within:ring-offset-2 hover:bg-[#476F52]">
                <Camera className="size-4" aria-hidden="true" />{t('Сфотографувати', 'Take a photo')}
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={chooseFile} />
              </label>
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[#D2DDD4] px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-[#568362] hover:bg-[#EDF4EE] dark:border-[#3A4B3E] dark:hover:bg-[#202A22]">
                <ImageUp className="size-4" aria-hidden="true" />{t('Вибрати з галереї або файлу', 'Choose from gallery or file')}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={chooseFile} data-testid="receipt-file" />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">{t('JPEG, PNG або WebP до 15 МБ. Перше розпізнавання завантажує модуль (~8 МБ) з цього сайту; далі він працює з кешу.',
              'JPEG, PNG or WebP up to 15 MB. The first recognition downloads the module (~8 MB) from this site; later it runs from cache.')}</p>
            {preview && <figure className="space-y-2">
              <div className="flex max-h-[45vh] justify-center overflow-hidden rounded-2xl bg-[#EDF4EE] p-2 dark:bg-[#202A22]">
                <img src={preview} alt={t('Попередній перегляд чека', 'Receipt preview')} className="max-h-[42vh] object-contain transition-transform"
                  style={{ transform: `rotate(${rotation}deg)` }} />
              </div>
              <figcaption className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setRotation((value) => ((value + 270) % 360) as Rotation)}>
                  <RotateCcw className="size-4" aria-hidden="true" />{t('Повернути ліворуч', 'Rotate left')}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setRotation((value) => ((value + 90) % 360) as Rotation)}>
                  <RotateCw className="size-4" aria-hidden="true" />{t('Повернути праворуч', 'Rotate right')}
                </Button>
                <Button type="button" size="sm" onClick={() => { void recognize(); }}>{t('Розпізнати чек', 'Recognise receipt')}</Button>
                {attempted && <Button type="button" variant="outline" size="sm" onClick={() => { void recognize('faded'); }}>
                  {t('Спробувати обробку тьмяного чека', 'Try faded receipt mode')}
                </Button>}
              </figcaption>
            </figure>}
            <details className="rounded-2xl border border-[#E3EAE4] p-3 dark:border-[#2A372D]" open={!preview && pasted.length > 0 ? true : undefined}>
              <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <ClipboardPaste className="size-4" aria-hidden="true" />{t('Вставити текст чека', 'Paste receipt text')}
              </summary>
              <div className="mt-3 space-y-2">
                <textarea value={pasted} onChange={(event) => setPasted(event.target.value)} rows={7} maxLength={20000}
                  aria-label={t('Текст чека', 'Receipt text')} className={cn(field, 'py-2 font-mono')}
                  placeholder={t('Наприклад: МОЛОКО 2,5% 900Г   38,90', 'For example: MILK 2.5% 900G   38.90')} />
                <Button type="button" variant="secondary" size="sm" disabled={!pasted.trim()} onClick={() => review(parseReceiptText(pasted), null)}>
                  {t('Розібрати текст', 'Read the text')}
                </Button>
              </div>
            </details>
          </div>}

          {step === 'recognizing' && <div className="space-y-3" aria-live="polite">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {progress?.stage === 'recognizing' ? t('Розпізнаємо текст…', 'Recognising text…')
                : progress?.stage === 'loading' ? t('Завантажуємо модуль розпізнавання…', 'Loading the recognition module…')
                  : t('Готуємо зображення…', 'Preparing the image…')}
            </p>
            <progress className="h-2 w-full accent-[#568362]" max={1} value={progress?.stage === 'recognizing' ? progress.progress : undefined}
              aria-label={t('Хід розпізнавання', 'Recognition progress')} />
            <Button type="button" variant="outline" size="sm" onClick={cancelRecognition}>{t('Скасувати', 'Cancel')}</Button>
          </div>}

          {step === 'review' && receipt && <div className="space-y-4">
            {aiDraft && <p className={warn}>{t('Результат ШІ. Звірте з чеком і відмітьте кожен товар, який хочете додати.',
              'AI result. Compare it with the receipt and select each item you want to add.')}</p>}
            <div className="grid gap-2 rounded-2xl bg-[#EDF4EE]/60 p-3 text-sm dark:bg-[#202A22] sm:grid-cols-3">
              <p><span className="block text-xs text-muted-foreground">{t('Магазин', 'Store')}</span>{receipt.store?.name ?? t('Не визначено', 'Not detected')}</p>
              <label className="block">
                <span className="block text-xs text-muted-foreground">{t('Дата покупки', 'Purchase date')}</span>
                <input type="date" value={purchasedOn} max={today} min="2000-01-01" onChange={(event) => setPurchasedOn(event.target.value)} className={field} />
              </label>
              <p><span className="block text-xs text-muted-foreground">{t('Сума чека', 'Receipt total')}</span>
                {receipt.total !== null ? `${receipt.total.toFixed(2)} ₴` : t('Не знайдено', 'Not found')}</p>
            </div>
            {!receipt.purchasedOn && <p className={warn}>{t('Дату на чеку не знайдено: дата покупки залишиться невідомою, якщо не вказати її.', 'No date was found: the purchase date stays unknown unless you enter it.')}</p>}
            {receipt.warnings.includes('adjusted-items') && <p className={warn}>
              {t('Повернення, скасовані позиції та рядки з невизначеним залишком вилучено. Звірте покупки з чеком і додайте лише фактично придбані товари.',
                'Returns, cancelled items and rows with an uncertain net quantity were left out. Review the list and add only the products you bought.')}
            </p>}
            {receipt.warnings.includes('total-mismatch') && <p className={warn}>
              {t(`Сума позицій (${receipt.linesTotal.toFixed(2)} ₴) не збігається з підсумком чека. Можливо, якийсь рядок пропущено або прочитано з помилкою.`,
                `The items add up to ${receipt.linesTotal.toFixed(2)} ₴, not the receipt total. A line may be missing or misread.`)}
            </p>}
            {ocrConfidence !== null && ocrConfidence < RECEIPT_OCR_REVIEW_THRESHOLD && <p className={warn}>
              {t('Фото прочитано з низькою впевненістю. Уважно перевірте назви й кількості.', 'The photo was read with low confidence. Check names and amounts carefully.')}
            </p>}
            {(ocrConfidence !== null || aiDraft) && file && !retryResult && <Button type="button" variant="outline" size="sm"
              onClick={() => { void recognize(profile === 'document' ? 'faded' : 'document'); }}>
              {t('Повторити локально', 'Retry locally')}
            </Button>}
            {retryResult && <div className="space-y-2 rounded-2xl border border-[#D2DDD4] p-3 text-sm dark:border-[#3A4B3E]">
              <p role="status">{t(`Повторне розпізнавання знайшло ${retryResult.receipt.lines.length} позицій. Поточні правки збережено.`,
                `The new scan found ${retryResult.receipt.lines.length} items. Your current edits are intact.`)}</p>
              <p className="max-h-24 overflow-auto break-words text-xs text-muted-foreground">
                {retryResult.receipt.lines.map(({ name }) => name).join(' · ')}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setRetryResult(null)}>{t('Зберегти поточні правки', 'Keep current edits')}</Button>
                <Button type="button" size="sm" onClick={() => adopt(retryResult.receipt, retryResult.confidence, retryResult.pass)}>
                  {t('Замінити результат і правки', 'Replace scan and edits')}
                </Button>
              </div>
            </div>}
            <p className="text-xs text-muted-foreground">{t('Ціни потрібні лише для перевірки: їх не зберігаємо в запасах і не використовуємо для каталогу цін. Терміни придатності не вигадуємо — вкажіть їх, якщо знаєте.',
              'Prices are only for checking: they are not stored in the pantry or used for the price catalog. Expiry dates are never guessed — enter them if you know them.')}</p>

            <ul className="space-y-3" aria-label={t('Розпізнані покупки', 'Recognised purchases')}>
              {food.map((row) => {
                const conflict = unitConflict(row);
                const bad = row.selected && !isValidReceiptDraft(draftOf(row));
                const label = row.name || t('Нова позиція', 'New item');
                const filtering = search?.key === row.key && search.query.trim() !== '';
                const candidateIds = new Set(row.candidates.map(({ ingredientId }) => ingredientId));
                const catalogItems = filtering ? matches.filter(({ id }) => !candidateIds.has(id)) : [];
                const hasSelected = !row.ingredientId || candidateIds.has(row.ingredientId) || catalogItems.some(({ id }) => id === row.ingredientId);
                return (
                  <li key={row.key} className={cn('space-y-2 rounded-2xl border p-3 text-sm', row.selected ? 'border-[#9AC9A6] dark:border-[#3E6447]' : 'border-[#E3EAE4] dark:border-[#2A372D]')}>
                    <div className="flex items-start gap-2">
                      <input type="checkbox" checked={row.selected} onChange={(event) => update(row.key, { selected: event.target.checked })}
                        className="mt-3 size-5 accent-[#568362]" aria-label={t(`Додати до запасів · ${label}`, `Add to pantry · ${label}`)} />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="block">
                            <span className="block pb-1 text-xs text-muted-foreground">{t('Назва з чека', 'Name on receipt')}</span>
                            <input value={row.name} maxLength={160} onChange={(event) => update(row.key, { name: event.target.value })} className={field}
                              aria-label={t(`Назва · ${label}`, `Name · ${label}`)} />
                          </label>
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
                              <span className="text-muted-foreground">{t('Продукт у запасах', 'Pantry ingredient')}</span>
                              <button type="button" className="min-h-8 underline underline-offset-2" aria-expanded={search?.key === row.key}
                                onClick={() => setSearch(search?.key === row.key ? null : { key: row.key, query: '' })}>
                                {t('Пошук у каталозі', 'Search catalog')}
                              </button>
                            </div>
                            {search?.key === row.key && <input type="search" value={search.query} className={cn(field, 'mb-2')}
                              placeholder={t('Назва або синонім', 'Name or synonym')}
                              aria-label={t(`Пошук у каталозі · ${label}`, `Search catalog · ${label}`)}
                              onChange={(event) => setSearch({ key: row.key, query: event.target.value })} />}
                            <select value={row.ingredientId ?? ''} className={field} aria-label={t(`Продукт у запасах · ${label}`, `Pantry ingredient · ${label}`)}
                              onChange={(event) => {
                                update(row.key, { ingredientId: event.target.value || null, selected: true });
                                setSearch(null);
                              }}>
                              <option value="">{t('Власний продукт (без прив’язки)', 'Custom item (not linked)')}</option>
                              {!hasSelected && row.ingredientId && <option value={row.ingredientId}>{labelOf(row.ingredientId)}</option>}
                              {row.candidates.length > 0 && <optgroup label={t('Схожі продукти', 'Likely matches')}>
                                {row.candidates.map((item) => <option key={item.ingredientId} value={item.ingredientId}>{language === 'uk' ? item.label : item.labelEn}</option>)}
                              </optgroup>}
                              {catalogItems.length > 0 && <optgroup label={t('Результати пошуку', 'Search results')}>
                                {catalogItems.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                              </optgroup>}
                            </select>
                            {filtering && matches.length === 0 && <p className="text-xs text-muted-foreground">{t('Збігів немає', 'No matches')}</p>}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <input type="number" min="0" step="any" inputMode="decimal" value={row.quantity} className={field} disabled={row.unknownQuantity}
                            onChange={(event) => update(row.key, { quantity: event.target.value })}
                            aria-label={t(`Кількість · ${label}`, `Quantity · ${label}`)} placeholder={t('Кількість', 'Quantity')} />
                          <select value={row.unit} className={field} disabled={row.unknownQuantity} onChange={(event) => update(row.key, { unit: event.target.value as PantryUnit })}
                            aria-label={t(`Одиниця · ${label}`, `Unit · ${label}`)}>
                            {(Object.keys(PANTRY_UNITS) as PantryUnit[]).map((unit) => <option key={unit} value={unit}>{PANTRY_UNITS[unit][language]}</option>)}
                          </select>
                          <input type="number" min="0" step="0.01" inputMode="decimal" value={row.total} className={field}
                            onChange={(event) => update(row.key, { total: event.target.value })}
                            aria-label={t(`Сума, ₴ · ${label}`, `Amount, ₴ · ${label}`)} placeholder={t('Сума, ₴', 'Amount, ₴')} />
                          <input type="date" min="2000-01-01" max="2099-12-31" value={row.expiresOn} className={field}
                            onChange={(event) => update(row.key, { expiresOn: event.target.value })}
                            aria-label={t(`Термін придатності · ${label}`, `Expiry date · ${label}`)} title={t('Термін придатності (необов’язково)', 'Expiry date (optional)')} />
                        </div>
                        {(!row.quantity || row.unknownQuantity) && <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs">
                          <input type="checkbox" checked={row.unknownQuantity} className="size-5 accent-[#568362]"
                            onChange={(event) => update(row.key, { unknownQuantity: event.target.checked, ...(event.target.checked ? { selected: true } : {}) })} />
                          {unknownAmount}
                        </label>}
                        {(row.lowConfidence || row.uncertain.length > 0 || row.match === 'probable' || row.match === 'ambiguous' || row.match === 'none') && !row.manual &&
                          <p className={cn(warn, 'flex items-start gap-1')}>
                            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {row.match === 'ambiguous' && t('Назва може означати різні продукти — оберіть потрібний. ', 'The name can mean different products — choose one. ')}
                              {row.lowConfidence && t('Рядок прочитано з низькою впевненістю. ', 'This line was read with low confidence. ')}
                              {row.match === 'probable' && t('Є ймовірний відповідник — перевірте назву. ', 'A likely match is available — check the name. ')}
                              {row.match === 'none' && t('Продукт не знайдено в каталозі: оберіть його або залиште власну назву. ', 'Not found in the catalog: choose an ingredient or keep the name. ')}
                              {row.uncertain.length > 0 && t(`Перевірте ${row.uncertain.map((item) => fieldNames[item][0]).join(', ')}.`,
                                `Check the ${row.uncertain.map((item) => fieldNames[item][1]).join(', ')}.`)}
                            </span>
                          </p>}
                        {conflict && <p className={warn}>{t(`Ваші наявні партії цього продукту обліковуються в «${conflict}». Одиниці не перераховуються автоматично — за потреби змініть одиницю.`,
                          `Your existing lots of this ingredient use “${conflict}”. Units are not converted automatically — change the unit if needed.`)}</p>}
                        {bad && <p className={warn}>{t('Вкажіть назву або продукт, перевірте дату та введіть кількість або позначте її як невідому.',
                          'Choose an ingredient or enter a name, check the date, and enter a quantity or mark it unknown.')}</p>}
                        {!row.manual && row.printedName !== row.name && <p className="text-xs text-muted-foreground">{t('У чеку:', 'On the receipt:')} {row.printedName}</p>}
                      </div>
                      <Button type="button" variant="ghost" size="sm" className="px-2" aria-label={t(`Видалити позицію · ${label}`, `Remove item · ${label}`)}
                        onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((current) => [...current, {
              key: `manual-${newInventoryId()}`, manual: true, selected: true, name: '', printedName: '', ingredientId: null, candidates: [], match: 'none',
              quantity: '', unit: 'pcs', total: '', expiresOn: '', uncertain: [], unknownQuantity: false, lowConfidence: false,
            }])}>
              <Plus className="size-4" aria-hidden="true" />{t('Додати пропущену позицію', 'Add a missed item')}
            </Button>
            {nonFood.length > 0 && <div className="rounded-2xl bg-[#F1F4F1] p-3 text-sm dark:bg-[#202A22]">
              <p className="font-semibold">{t('Не продукти — не додаються до холодильника', 'Not food — not added to the pantry')}</p>
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">{nonFood.map((row) => <li key={row.key}>{row.name}</li>)}</ul>
            </div>}
          </div>}

          {step === 'confirm' && <div className="space-y-3">
            <p className="text-sm">{t(`До запасів буде додано ${selected.length} нових партій. Наявні партії не змінюються: кожна покупка зберігається окремо зі своєю датою.`,
              `${selected.length} new lots will be added. Existing lots stay unchanged: each purchase is kept separately with its own date.`)}</p>
            <ul className="divide-y divide-[#E3EAE4] rounded-2xl bg-[#EDF4EE]/60 px-3 text-sm dark:divide-[#3A4B3E] dark:bg-[#202A22]">
              {selected.map((row) => <li key={row.key} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium">{productName(row)}</span>
                <span className="tabular-nums">{amount(row)}{row.expiresOn ? ` · ${t('до', 'until')} ${row.expiresOn}` : ''}</span>
              </li>)}
            </ul>
            <p className="text-xs text-muted-foreground">{purchasedOn ? t(`Дата покупки: ${purchasedOn}.`, `Purchase date: ${purchasedOn}.`) : t('Дата покупки: невідома.', 'Purchase date: unknown.')}</p>
            {duplicate && <div role="alert" className="space-y-2 rounded-xl bg-[#FFF4DC] p-3 text-sm text-[#6B4E12] dark:bg-[#3A3220] dark:text-[#F1D58F]">
              <p>{t('Цей чек уже імпортовано раніше. Повторне додавання створить ще одну копію покупок.', 'This receipt was already imported. Adding it again creates another copy of the purchases.')}</p>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => { void confirm(true); }}>{t('Все одно додати ще раз', 'Add again anyway')}</Button>
            </div>}
          </div>}

          {step === 'result' && <div className="space-y-3" role="status">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#386342] dark:text-[#9AC9A6]">
              <Check className="size-4" aria-hidden="true" />{t(`Додано до запасів: ${imported.length} партій.`, `Added to the pantry: ${imported.length} lots.`)}
            </p>
            <ul className="list-disc pl-5 text-sm">
              {imported.map((lot) => <li key={lot.id}>{lot.ingredientId ? labelOf(lot.ingredientId) : lot.name} · {lot.stock.quantity !== null
                ? `${formatPantryQuantity(lot.stock.quantity, language)} ${PANTRY_UNITS[lot.stock.unit][language]}` : unknownAmount}</li>)}
            </ul>
          </div>}
        </div>

        <div className="shrink-0 border-t border-[#E3EAE4] p-4 dark:border-[#2A372D] sm:px-6">
          <div className="flex flex-wrap justify-end gap-2">
            {step === 'review' && <>
              {(invalid.length > 0 || dateInvalid) && <p className={cn(warn, 'mr-auto self-center')}>{t('Виправте позначені позиції.', 'Fix the marked items.')}</p>}
              <Button type="button" variant="outline" size="sm" onClick={restart}>{t('Інший чек', 'Another receipt')}</Button>
              <Button type="button" size="sm" disabled={!selected.length || invalid.length > 0 || dateInvalid} onClick={() => setStep('confirm')}>
                {t(`Далі (${selected.length})`, `Next (${selected.length})`)}
              </Button>
            </>}
            {step === 'confirm' && <>
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => { setDuplicate(false); setStep('review'); }}>{t('Назад', 'Back')}</Button>
              <Button type="button" size="sm" disabled={pending || duplicate} onClick={() => { void confirm(); }}>
                {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {t(`Підтвердити й додати (${selected.length})`, `Confirm and add (${selected.length})`)}
              </Button>
            </>}
            {step === 'result' && <>
              <Button type="button" variant="outline" size="sm" onClick={restart}>{t('Сканувати ще чек', 'Scan another receipt')}</Button>
              <Button type="button" size="sm" onClick={onClose}>{t('Готово', 'Done')}</Button>
            </>}
            {(step === 'upload' || step === 'recognizing') && <Button type="button" variant="outline" size="sm" onClick={() => { abort.current?.abort(); onClose(); }}>
              {t('Закрити', 'Close')}
            </Button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
