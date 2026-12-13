// Browser-side photo preparation. The photo is decoded, turned upright, optionally rotated by the user and
// redrawn into a new JPEG. Redrawing keeps only pixels, so EXIF data, camera details and GPS coordinates are
// not sent. The longest side is limited so package labels stay legible while the upload stays small.
import {
  MAX_PHOTO_BYTES, MAX_PHOTO_SIDE, MAX_SOURCE_BYTES, MIN_PHOTO_SIDE, PHOTO_TYPES, sniffPhotoType, type PhotoType,
} from './contract';

export type Rotation = 0 | 90 | 180 | 270;
export type SourceProblem = 'type' | 'size' | 'empty' | 'decode' | 'small';
export type QualityHint = 'dark' | 'blurry';

export class PhotoError extends Error {
  constructor(readonly reason: SourceProblem) { super(reason); }
}

export interface PreparedPhoto {
  type: PhotoType;
  data: string;
  bytes: number;
  width: number;
  height: number;
  hints: QualityHint[];
}

/** Checks the real file type from its first bytes and the file size before anything is decoded. */
export async function checkPhotoFile(file: Blob): Promise<SourceProblem | null> {
  if (!file.size) return 'empty';
  if (file.size > MAX_SOURCE_BYTES) return 'size';
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const type = sniffPhotoType(head);
  return type && PHOTO_TYPES.includes(type) ? null : 'type';
}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    // «from-image» applies the camera orientation, so the redrawn copy is upright without EXIF.
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError('decode');
  }
}

function toBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new PhotoError('decode')), 'image/jpeg', quality));
}

/** Local hints only (no upload needed): very dark photos and photos without sharp edges. */
export function qualityHints(pixels: Uint8ClampedArray, width: number, height: number): QualityHint[] {
  const gray = new Float32Array(width * height);
  let sum = 0;
  for (let index = 0; index < gray.length; index++) {
    const value = 0.299 * pixels[index * 4] + 0.587 * pixels[index * 4 + 1] + 0.114 * pixels[index * 4 + 2];
    gray[index] = value;
    sum += value;
  }
  const hints: QualityHint[] = [];
  if (sum / gray.length < 45) hints.push('dark');
  // Variance of the Laplacian: low values mean no sharp edges anywhere in the frame.
  let mean = 0;
  let squares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const at = y * width + x;
      const laplacian = gray[at - width] + gray[at + width] + gray[at - 1] + gray[at + 1] - 4 * gray[at];
      mean += laplacian;
      squares += laplacian * laplacian;
      count++;
    }
  }
  if (count) {
    mean /= count;
    if (squares / count - mean * mean < 30 && !hints.includes('dark')) hints.push('blurry');
  }
  return hints;
}

/** Decodes, rotates, resizes and re-encodes one photo. Throws PhotoError when the file is not a usable image. */
export async function preparePhoto(file: Blob, rotation: Rotation = 0): Promise<PreparedPhoto> {
  const problem = await checkPhotoFile(file);
  if (problem) throw new PhotoError(problem);
  const bitmap = await decode(file);
  try {
    if (Math.min(bitmap.width, bitmap.height) < MIN_PHOTO_SIDE) throw new PhotoError('small');
    const turned = rotation === 90 || rotation === 270;
    let scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 6; attempt++) {
      const width = Math.max(1, Math.round((turned ? bitmap.height : bitmap.width) * scale));
      const height = Math.max(1, Math.round((turned ? bitmap.width : bitmap.height) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new PhotoError('decode');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, width, height);
      context.translate(width / 2, height / 2);
      context.rotate((rotation * Math.PI) / 180);
      const drawWidth = bitmap.width * scale;
      const drawHeight = bitmap.height * scale;
      context.drawImage(bitmap, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      const quality = attempt < 3 ? [0.86, 0.78, 0.7][attempt] : 0.72;
      const blob = await encode(canvas, quality);
      if (blob.size <= MAX_PHOTO_BYTES) {
        const sample = document.createElement('canvas');
        sample.width = 160;
        sample.height = Math.max(1, Math.round(160 * height / width));
        const sampleContext = sample.getContext('2d');
        sampleContext?.drawImage(canvas, 0, 0, sample.width, sample.height);
        const pixels = sampleContext?.getImageData(0, 0, sample.width, sample.height).data;
        return {
          type: 'image/jpeg', data: toBase64(await blob.arrayBuffer()), bytes: blob.size, width, height,
          hints: pixels ? qualityHints(pixels, sample.width, sample.height) : [],
        };
      }
      if (attempt >= 2) scale *= 0.8;
    }
    throw new PhotoError('size');
  } finally {
    bitmap.close();
  }
}
