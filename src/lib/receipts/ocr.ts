// Local receipt OCR with Tesseract.js. The engine, its WebAssembly core and the Ukrainian + English
// language data are served by this app (see scripts/vite/ocrAssets.ts) and run in a Web Worker on the
// device: the photo is not uploaded anywhere and no paid or AI API is used. The module is imported only
// when the user starts recognition, so it does not add to the app's start-up bundle.

import { OCR_BASE, OCR_WORKER_PATH } from './assetPaths';
import { prepareReceiptPages, type OcrProfile, type Rotation } from './imagePreparation';
import { mergeReceiptPages, orderReceiptLines, type LocatedLine, type OcrLine } from './ocrLayout';
export type { OcrProfile, Rotation } from './imagePreparation';
export const RECEIPT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Phone photos are 2–8 MB; anything larger is not a receipt photo we can process comfortably on a phone. */
export const RECEIPT_IMAGE_MAX_BYTES = 15 * 1024 * 1024;

export type ReceiptImageProblem = 'type' | 'size' | 'empty';

export function checkReceiptImage(file: Pick<File, 'type' | 'size'>): ReceiptImageProblem | null {
  if (!(RECEIPT_IMAGE_TYPES as readonly string[]).includes(file.type)) return 'type';
  if (file.size === 0) return 'empty';
  if (file.size > RECEIPT_IMAGE_MAX_BYTES) return 'size';
  return null;
}

export interface OcrProgress {
  stage: 'preparing' | 'loading' | 'recognizing';
  /** 0..1 within the stage. */
  progress: number;
}

export interface OcrResult {
  text: string;
  /** Mean confidence 0..100 reported by Tesseract. */
  confidence: number;
  lines: OcrLine[];
  durationMs: number;
}

export class OcrError extends Error {
  constructor(readonly reason: 'cancelled' | 'image' | 'engine' | 'empty' | 'blocked', options?: { cause?: unknown }) {
    super(reason, options);
    this.name = 'OcrError';
  }
}

// A minimal module using one SIMD instruction; validate() is synchronous and does not run code.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

function corePath() {
  let simd = false;
  try { simd = WebAssembly.validate(SIMD_PROBE); } catch { simd = false; }
  return `${OCR_BASE}${simd ? 'tesseract-core-simd-lstm' : 'tesseract-core-lstm'}.js`;
}

/** Downloading ~8 MB on first use can be slow; a worker that never answers must not leave the user waiting. */
const LOAD_TIMEOUT_MS = 120_000;
const RECOGNITION_TIMEOUT_MS = 120_000;

function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new OcrError('engine')), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

export async function recognizeReceiptImage(
  image: Blob,
  { rotation = 0, profile = 'document', signal, onProgress }: { rotation?: Rotation; profile?: OcrProfile; signal?: AbortSignal; onProgress?: (progress: OcrProgress) => void } = {},
): Promise<OcrResult> {
  const started = performance.now();
  const cancelled = () => new OcrError('cancelled');
  if (signal?.aborted) throw cancelled();
  if (typeof WebAssembly !== 'object' || typeof Worker !== 'function') throw new OcrError('engine');
  onProgress?.({ stage: 'preparing', progress: 0 });
  const prepared = await prepareReceiptPages(image, rotation, profile).catch((cause: unknown) => { throw new OcrError('image', { cause }); });
  let canvas: HTMLCanvasElement | undefined;
  let worker: import('@/vendor/ocr/tesseract.esm.min.js').TesseractWorker | undefined;
  let finished = false;
  let rejectCancelled: (error: OcrError) => void;
  const cancellation = new Promise<never>((_, reject) => { rejectCancelled = reject; });
  void cancellation.catch(() => undefined);
  const abort = () => rejectCancelled(cancelled());
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (signal?.aborted) throw cancelled();
    if (signal?.aborted) throw cancelled();
    onProgress?.({ stage: 'loading', progress: 0 });
    const { default: { createWorker, OEM, PSM } } = await import('@/vendor/ocr/tesseract.esm.min.js');
    if (signal?.aborted) throw cancelled();
    let failed: ((error: unknown) => void) | undefined;
    const crashed = new Promise<never>((_, reject) => { failed = reject; });
    crashed.catch(() => undefined);
    let part = 0;
    const partCount = prepared.pages.length;
    const loading = createWorker(['ukr', 'eng'], OEM.LSTM_ONLY, {
      workerPath: OCR_WORKER_PATH, corePath: corePath(), langPath: OCR_BASE.replace(/\/$/u, ''),
      workerBlobURL: false, gzip: true, cacheMethod: 'write',
      errorHandler: (error: unknown) => failed?.(error),
      logger: ({ status, progress }) => {
        if (finished || signal?.aborted) return;
        if (status === 'recognizing text') onProgress?.({ stage: 'recognizing', progress: (part + progress) / partCount });
        else onProgress?.({ stage: 'loading', progress: Number.isFinite(progress) ? progress : 0 });
      },
    }).then((instance) => {
      if (finished) void instance.terminate().catch(() => undefined);
      return instance;
    });
    worker = await within(Promise.race([cancellation, crashed, loading]), LOAD_TIMEOUT_MS);
    const setParameters = worker.setParameters({ tessedit_pageseg_mode: profile === 'faded' ? PSM.SINGLE_COLUMN : PSM.SINGLE_BLOCK,
      preserve_interword_spaces: '1', user_defined_dpi: '300' });
    await within(Promise.race([cancellation, crashed, setParameters]), RECOGNITION_TIMEOUT_MS);
    const getLines = (blocks: Awaited<ReturnType<NonNullable<typeof worker>['recognize']>>['data']['blocks']) =>
      (blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
    const recognize = (source: HTMLCanvasElement) => within(Promise.race([cancellation, crashed,
      worker!.recognize(source, {}, { text: true, blocks: true })]), RECOGNITION_TIMEOUT_MS);
    const pages: Array<{ from: number; to: number; offset: number; lines: LocatedLine[] }> = [];
    const fallback: string[] = [];
    let combinedConfidence = 0;
    for (const { render, from, to, offset } of prepared.pages) {
      if (signal?.aborted) throw cancelled();
      canvas = render();
      const { data } = await recognize(canvas);
      canvas.width = canvas.height = 0;
      canvas = undefined;
      pages.push({ from, to, offset, lines: getLines(data.blocks).filter(({ bbox }) => bbox) });
      fallback.push(data.text);
      combinedConfidence += data.confidence;
      part++;
    }
    const hasGeometry = !pages.some((page, index) => !page.lines.length && fallback[index].trim());
    const lines = !hasGeometry ? [] : pages.length === 1 ? orderReceiptLines(pages[0].lines) : mergeReceiptPages(pages);
    const text = lines.length ? lines.map((line) => line.text).join('\n') : fallback.join('\n');
    const confidence = combinedConfidence / partCount;
    if (!text.trim()) throw new OcrError('empty');
    return { text, confidence: Math.round(confidence), lines, durationMs: Math.round(performance.now() - started) };
  } catch (error) {
    if (error instanceof OcrError) throw error;
    if (signal?.aborted) throw cancelled();
    const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
    const blocked = (error instanceof DOMException && error.name === 'SecurityError') ||
      /wasm-unsafe-eval|content security policy/iu.test(message);
    throw new OcrError(blocked ? 'blocked' : 'engine', { cause: error });
  } finally {
    finished = true;
    signal?.removeEventListener('abort', abort);
    await worker?.terminate().catch(() => undefined);
    if (canvas) canvas.width = canvas.height = 0;
    prepared.close();
  }
}
