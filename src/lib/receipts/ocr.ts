// Local receipt OCR with Tesseract.js. The engine, its WebAssembly core and the Ukrainian + English
// language data are served by this app (see scripts/vite/ocrAssets.ts) and run in a Web Worker on the
// device: the photo is not uploaded anywhere and no paid or AI API is used. The module is imported only
// when the user starts recognition, so it does not add to the app's start-up bundle.

export const OCR_BASE = '/ocr/v7/';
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

export type Rotation = 0 | 90 | 180 | 270;

export interface OcrProgress {
  stage: 'preparing' | 'loading' | 'recognizing';
  /** 0..1 within the stage. */
  progress: number;
}

export interface OcrLine { text: string; confidence: number }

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

/**
 * WebAssembly may be switched off by the site's Content-Security-Policy (it needs 'wasm-unsafe-eval').
 * Compiling an empty module is enough to find out; the worker gets the same policy.
 */
export function canCompileWebAssembly() {
  try {
    new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    return true;
  } catch {
    return false;
  }
}

/** Downloading ~8 MB on first use can be slow; a worker that never answers must not leave the user waiting. */
const LOAD_TIMEOUT_MS = 120_000;
const RECOGNITION_TIMEOUT_MS = 120_000;

function within<T>(promise: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => { onTimeout(); reject(new OcrError('engine')); }, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/** Longest side after scaling. Enough for receipt print at ~300 dpi while keeping phone memory in check. */
const MAX_SIDE = 2400;
const MIN_WIDTH = 900;

/**
 * Applies the user's rotation, scales to a size Tesseract reads well and converts to grayscale with a
 * contrast stretch. EXIF orientation is applied by createImageBitmap.
 */
export async function prepareReceiptImage(image: Blob, rotation: Rotation): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' });
  } catch (error) {
    throw new OcrError('image', { cause: error });
  }
  try {
    const turned = rotation === 90 || rotation === 270;
    const width = turned ? bitmap.height : bitmap.width;
    const height = turned ? bitmap.width : bitmap.height;
    let scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    if (width * scale < MIN_WIDTH) scale = Math.min(MIN_WIDTH / width, MAX_SIDE * 1.5 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new OcrError('image');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate((rotation * Math.PI) / 180);
    const drawWidth = bitmap.width * scale, drawHeight = bitmap.height * scale;
    context.drawImage(bitmap, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
    context.setTransform(1, 0, 0, 1, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const data = pixels.data;
    const histogram = new Uint32Array(256);
    for (let index = 0; index < data.length; index += 4) {
      const gray = Math.round(0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]);
      data[index] = gray;
      histogram[gray]++;
    }
    // Stretch between the 1st and 99th percentile so faded thermal print gets darker.
    const total = data.length / 4;
    let low = 0, high = 255, seen = 0;
    while (low < 255 && (seen += histogram[low]) < total * 0.01) low++;
    seen = 0;
    while (high > 0 && (seen += histogram[high]) < total * 0.01) high--;
    const range = Math.max(1, high - low);
    for (let index = 0; index < data.length; index += 4) {
      const value = Math.max(0, Math.min(255, ((data[index] - low) * 255) / range));
      data[index] = data[index + 1] = data[index + 2] = value;
      data[index + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function recognizeReceiptImage(
  image: Blob,
  { rotation = 0, signal, onProgress }: { rotation?: Rotation; signal?: AbortSignal; onProgress?: (progress: OcrProgress) => void } = {},
): Promise<OcrResult> {
  const started = performance.now();
  const cancelled = () => new OcrError('cancelled');
  if (signal?.aborted) throw cancelled();
  if (typeof WebAssembly !== 'object' || !canCompileWebAssembly()) throw new OcrError('blocked');
  onProgress?.({ stage: 'preparing', progress: 0 });
  const canvas = await prepareReceiptImage(image, rotation);
  if (signal?.aborted) throw cancelled();
  onProgress?.({ stage: 'loading', progress: 0 });

  const { createWorker, OEM, PSM } = await import('tesseract.js');
  if (signal?.aborted) throw cancelled();
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let aborted = false;
  const abort = () => {
    aborted = true;
    void worker?.terminate().catch(() => undefined);
  };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    let failed: ((error: unknown) => void) | undefined;
    const crashed = new Promise<never>((_, reject) => { failed = reject; });
    crashed.catch(() => undefined);
    worker = await within(Promise.race([crashed, createWorker(['ukr', 'eng'], OEM.LSTM_ONLY, {
      workerPath: `${OCR_BASE}worker.min.js`, corePath: corePath(), langPath: OCR_BASE.replace(/\/$/u, ''),
      workerBlobURL: false, gzip: true, cacheMethod: 'write',
      errorHandler: (error: unknown) => failed?.(error),
      logger: ({ status, progress }) => {
        if (status === 'recognizing text') onProgress?.({ stage: 'recognizing', progress });
        else onProgress?.({ stage: 'loading', progress: Number.isFinite(progress) ? progress : 0 });
      },
    })]), LOAD_TIMEOUT_MS, abort);
    if (aborted) throw cancelled();
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: '1', user_defined_dpi: '300' });
    const { data } = await within(Promise.race([crashed, worker.recognize(canvas, {}, { text: true, blocks: true })]), RECOGNITION_TIMEOUT_MS, abort);
    if (aborted) throw cancelled();
    const lines = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.map((line) => ({ text: line.text.replace(/\s+$/u, ''), confidence: Math.round(line.confidence) }))));
    if (!data.text.trim()) throw new OcrError('empty');
    return { text: data.text, confidence: Math.round(data.confidence), lines, durationMs: Math.round(performance.now() - started) };
  } catch (error) {
    if (error instanceof OcrError) throw error;
    if (aborted || signal?.aborted) throw cancelled();
    throw new OcrError('engine', { cause: error });
  } finally {
    signal?.removeEventListener('abort', abort);
    if (!aborted) await worker?.terminate().catch(() => undefined);
    canvas.width = canvas.height = 0;
  }
}
