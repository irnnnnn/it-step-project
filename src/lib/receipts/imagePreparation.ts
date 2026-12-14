export type Rotation = 0 | 90 | 180 | 270;
export type OcrProfile = 'document' | 'faded';

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Canvas unavailable');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

function gray(pixels: Uint8ClampedArray, index: number) {
  return Math.round((299 * pixels[index] + 587 * pixels[index + 1] + 114 * pixels[index + 2]) / 1000);
}

function percentile(histogram: Uint32Array, count: number, quantile: number) {
  let index = 0, sum = histogram[0];
  while (index < 255 && sum < count * quantile) sum += histogram[++index];
  return index;
}

function thumbnail(source: HTMLCanvasElement, limit: number) {
  const scale = Math.min(1, limit / Math.max(source.width, source.height));
  const { canvas, context } = surface(source.width * scale, source.height * scale);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { width, height } = canvas;
  const pixels = context.getImageData(0, 0, width, height).data;
  const values = new Uint8Array(width * height);
  for (let i = 0; i < values.length; i++) values[i] = gray(pixels, i * 4);
  return { width, height, values };
}

/** Crop only a distinct bright sheet on darker surroundings. Keep generous margins around its full bounds. */
function paperBounds(source: HTMLCanvasElement) {
  const { width, height, values } = thumbnail(source, 560);
  const inner = new Uint32Array(256), outer = new Uint32Array(256);
  let inside = 0, outside = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = values[y * width + x];
    if (x > width * 0.32 && x < width * 0.68 && y > height * 0.28 && y < height * 0.72) {
      inner[value]++; inside++;
    } else if ((x < width * 0.07 || x > width * 0.93) && (y < height * 0.08 || y > height * 0.92)) {
      outer[value]++; outside++;
    }
  }
  const light = percentile(inner, inside, 0.8), dark = percentile(outer, outside, 0.75);
  if (light < 145 || light - dark < 45) return null;
  const cutoff = (light + dark) / 2;
  let left = width, top = height, right = 0, bottom = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    if (values[i] < cutoff || values[i + 1] < cutoff || values[i - 1] < cutoff) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right - left < width * 0.25 || bottom - top < height * 0.45) return null;
  const x = Math.max(0, left - width * 0.03) * source.width / width;
  const y = Math.max(0, top - height * 0.025) * source.height / height;
  const w = Math.min(width, right + width * 0.03 + 1) * source.width / width - x;
  const h = Math.min(height, bottom + height * 0.025 + 1) * source.height / height - y;
  return w * h < source.width * source.height * 0.93 ? { x, y, w, h, cutoff } : null;
}

/** Fit both long edges of a light sheet before deskewing. Reject irregular regions and background objects. */
function sheetGeometry(source: HTMLCanvasElement, cutoff: number) {
  const { width, height, values } = thumbnail(source, 820);
  const edges: Array<{ y: number; left: number; right: number }> = [];
  for (let y = 1; y < height - 1; y++) {
    let left = width, right = 0, light = 0;
    for (let x = 1; x < width - 1; x++) {
      const index = y * width + x;
      if (values[index] < cutoff || values[index - 1] < cutoff || values[index + 1] < cutoff) continue;
      left = Math.min(left, x); right = Math.max(right, x); light++;
    }
    if (right - left > width * 0.22 && light / (right - left) > 0.63) edges.push({ y, left, right });
  }
  if (edges.length < height * 0.45) return null;
  const central = edges.slice(Math.floor(edges.length * 0.18), Math.ceil(edges.length * 0.82));
  const gap = Math.max(2, Math.floor(central.length / 5));
  const sorted = (numbers: number[]) => numbers.sort((a, b) => a - b);
  const mid = (numbers: number[]) => sorted(numbers)[Math.floor(numbers.length / 2)];
  const edgeSlope = (side: 'left' | 'right') => mid(central.slice(0, -gap).map((row, i) =>
    (central[i + gap][side] - row[side]) / (central[i + gap].y - row.y)));
  const leftSlope = edgeSlope('left'), rightSlope = edgeSlope('right');
  if (Math.abs(leftSlope - rightSlope) > 0.035) return null;
  const tilt = -Math.atan((leftSlope + rightSlope) / 2);
  if (Math.abs(tilt) > 13 * Math.PI / 180) return null;
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  const project = (x: number, y: number) => ({ x: (x - width / 2) * cos + (y - height / 2) * sin,
    y: -(x - width / 2) * sin + (y - height / 2) * cos });
  const projectedLeft = central.map(({ left, y }) => project(left, y).x);
  const projectedRight = central.map(({ right, y }) => project(right, y).x);
  const left = mid(projectedLeft), right = mid(projectedRight);
  const spread = (list: number[]) => list[Math.floor(list.length * 0.9)] - list[Math.floor(list.length * 0.1)];
  if (Math.max(spread(projectedLeft), spread(projectedRight)) > (right - left) * 0.055) return null;
  const vertical = sorted(edges.flatMap(({ left, right, y }) => [project(left, y).y, project(right, y).y]));
  const margin = Math.max(3, (right - left) * 0.018);
  const ratio = source.height / height;
  const top = vertical[Math.floor(vertical.length * 0.008)] - margin;
  const bottom = vertical[Math.ceil(vertical.length * 0.992) - 1] + margin;
  return { angle: -tilt, x: (left - margin) * ratio, y: top * ratio,
    w: (right - left + 2 * margin) * ratio, h: (bottom - top) * ratio, cutoff };
}

/** Estimate small skew from repeated horizontal alignments of ink edges, not from the paper edges. */
function textSkew(source: HTMLCanvasElement) {
  const { width, height, values } = thumbnail(source, 850);
  const histogram = new Uint32Array(256);
  for (const value of values) histogram[value]++;
  const white = percentile(histogram, values.length, 0.74);
  const points: Array<[number, number]> = [];
  for (let y = Math.ceil(height * 0.06); y < height * 0.94; y++) {
    for (let x = Math.max(2, Math.ceil(width * 0.09)); x < width * 0.91; x++) {
      const i = y * width + x;
      if (values[i] < white - 44 && values[i - 2] > values[i] + 35) points.push([x - width / 2, y]);
    }
  }
  if (points.length < 150) return 0;
  const bins = new Uint32Array(height + width + 4);
  const score = (angle: number) => {
    const slope = Math.tan(angle * Math.PI / 180);
    bins.fill(0);
    for (const [x, y] of points) bins[Math.round(y - slope * x) + Math.floor(width / 2)]++;
    return bins.reduce((sum, count) => sum + count * count, 0);
  };
  const straight = score(0);
  let best = straight, angle = 0;
  for (let step = -14; step <= 14; step++) {
    if (!step) continue;
    const candidate = step * 0.4;
    const value = score(candidate);
    if (value > best) { best = value; angle = candidate; }
  }
  return best > straight * 1.16 && Math.abs(angle) >= 0.8 ? angle : 0;
}

/** Clear dark pixels connected to the perimeter of a positively identified sheet. */
function clearBackground(values: Uint8Array, width: number, height: number, cutoff: number) {
  const queue = new Uint32Array(values.length);
  let end = 0;
  function add(index: number) {
    if (values[index] >= cutoff) return;
    values[index] = 255;
    queue[end++] = index;
  }
  for (let x = 0; x < width; x++) { add(x); add((height - 1) * width + x); }
  for (let y = 1; y < height - 1; y++) { add(y * width); add(y * width + width - 1); }
  for (let offset = 0; offset < end; offset++) {
    const index = queue[offset];
    const column = index % width;
    if (column > 0) add(index - 1);
    if (column < width - 1) add(index + 1);
    if (index >= width) add(index - width);
    if (index + width < values.length) add(index + width);
  }
}

function readjust(source: HTMLCanvasElement, profile: OcrProfile, backgroundCutoff?: number) {
  const { width, height } = source;
  const context = source.getContext('2d')!;
  const pixels = context.getImageData(0, 0, width, height);
  const values = new Uint8Array(width * height);
  const histogram = new Uint32Array(256);
  for (let i = 0; i < values.length; i++) values[i] = gray(pixels.data, i * 4);
  if (backgroundCutoff !== undefined) clearBackground(values, width, height, backgroundCutoff);
  for (const value of values) histogram[value]++;
  const low = percentile(histogram, values.length, 0.01), high = percentile(histogram, values.length, 0.99);
  const range = Math.max(35, high - low);
  const stride = width + 1;
  // Use a local threshold only on the optional pass. A wide window keeps gradients from erasing thin print.
  const integral = profile === 'faded' ? new Uint32Array(stride * (height + 1)) : null;
  if (integral) for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += values[y * width + x];
      integral[(y + 1) * stride + x + 1] = row + integral[y * stride + x + 1];
    }
  }
  const radius = Math.max(12, Math.min(34, Math.round(width / 32)));
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
    let value = (values[i] - low) * 255 / range;
    if (integral) {
      const l = Math.max(0, x - radius), r = Math.min(width, x + radius + 1);
      const t = Math.max(0, y - radius), b = Math.min(height, y + radius + 1);
      const mean = (integral[b * stride + r] - integral[t * stride + r] - integral[b * stride + l] + integral[t * stride + l]) / ((r - l) * (b - t));
      // A soft transition limits jagged edges compared with mapping all pixels straight to black and white.
      value = 128 + 8 * (values[i] - mean + 13);
    }
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
}

function renderSingleReceipt(bitmap: ImageBitmap, rotation: Rotation, profile: OcrProfile) {
  const turned = rotation === 90 || rotation === 270;
  const width = turned ? bitmap.height : bitmap.width;
  const height = turned ? bitmap.width : bitmap.height;
  const previewScale = Math.min(1, 1300 / Math.max(width, height));
  const preview = surface(width * previewScale, height * previewScale);
  preview.context.translate(preview.canvas.width / 2, preview.canvas.height / 2);
  preview.context.rotate(rotation * Math.PI / 180);
  preview.context.drawImage(bitmap, -bitmap.width * previewScale / 2, -bitmap.height * previewScale / 2,
    bitmap.width * previewScale, bitmap.height * previewScale);
  const detectedPaper = paperBounds(preview.canvas);
  // Dark borders can help the default engine segment some receipts. Reserve aggressive cropping
  // and local binarisation for the explicitly requested alternate pass.
  const paper = profile === 'faded' ? detectedPaper : null;
  const conservative = profile === 'document' && (detectedPaper !== null || rotation !== 0);
  const bounds = paper ?? { x: 0, y: 0, w: preview.canvas.width, h: preview.canvas.height };
  const sample = surface(bounds.w, bounds.h);
  sample.context.drawImage(preview.canvas, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, sample.canvas.width, sample.canvas.height);
  if (paper) readjust(sample.canvas, 'document', paper.cutoff);
  const angle = conservative ? 0 : -textSkew(sample.canvas) * Math.PI / 180;
  preview.canvas.width = preview.canvas.height = sample.canvas.width = sample.canvas.height = 0;
  const w = bounds.w / previewScale, h = bounds.h / previewScale;
  const c = Math.cos(angle), s = Math.abs(Math.sin(angle));
  const desiredWidth = conservative ? Math.max(900, Math.min(w, 2400 * w / Math.max(w, h))) : Math.max(1000, Math.min(w, 1600));
  const scale = Math.min(desiredWidth / w, (conservative ? 3600 : 4000) / Math.max(w, h), Math.sqrt(4_800_000 / (w * h)));
  const frame = surface(w * scale, h * scale);
  frame.context.translate((width / 2 - bounds.x / previewScale) * scale, (height / 2 - bounds.y / previewScale) * scale);
  frame.context.rotate(rotation * Math.PI / 180);
  frame.context.drawImage(bitmap, -bitmap.width * scale / 2, -bitmap.height * scale / 2, bitmap.width * scale, bitmap.height * scale);
  readjust(frame.canvas, profile, paper?.cutoff);
  if (!angle) return frame.canvas;
  const { canvas, context } = surface((w * c + h * s) * scale, (h * c + w * s) * scale);
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(angle);
  context.drawImage(frame.canvas, -frame.canvas.width / 2, -frame.canvas.height / 2);
  frame.canvas.width = frame.canvas.height = 0;
  return canvas;
}

export interface ReceiptPage {
  offset: number;
  from: number;
  to: number;
  render(): HTMLCanvasElement;
}

/** Keep reading resolution on long sheets by drawing bounded overlapping bands from the original. */
export async function prepareReceiptPages(image: Blob, rotation: Rotation, profile: OcrProfile) {
  const bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' });
  let retained = false;
  try {
    const turned = rotation === 90 || rotation === 270;
    const width = turned ? bitmap.height : bitmap.width, height = turned ? bitmap.width : bitmap.height;
    if (height < 2650 && height < width * 3.1) {
      retained = true;
      const page: ReceiptPage = { from: 0, to: Infinity, offset: 0, render: () => renderSingleReceipt(bitmap, rotation, profile) };
      return { pages: [page], close: () => bitmap.close() };
    }
    const previewScale = Math.min(1, 1000 / Math.max(width, height));
    const preview = surface(width * previewScale, height * previewScale);
    preview.context.translate(preview.canvas.width / 2, preview.canvas.height / 2);
    preview.context.rotate(rotation * Math.PI / 180);
    preview.context.drawImage(bitmap, -bitmap.width * previewScale / 2, -bitmap.height * previewScale / 2,
      bitmap.width * previewScale, bitmap.height * previewScale);
    const paper = paperBounds(preview.canvas);
    const fitted = paper && sheetGeometry(preview.canvas, paper.cutoff);
    const angle = fitted ? fitted.angle : -textSkew(preview.canvas) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.abs(Math.sin(angle));
    const alignedWidth = width * cos + height * sin, alignedHeight = height * cos + width * sin;
    const bounds = fitted ? { w: fitted.w / previewScale, h: fitted.h / previewScale, x: fitted.x / previewScale, y: fitted.y / previewScale }
      : { w: alignedWidth, h: alignedHeight, x: -alignedWidth / 2, y: -alignedHeight / 2 };
    preview.canvas.width = preview.canvas.height = 0;
    const scale = Math.min(1050 / bounds.w, 13_000 / bounds.h);
    const outputHeight = Math.round(bounds.h * scale);
    const outputWidth = Math.round(bounds.w * scale);
    const slices = Math.ceil(outputHeight / 2000);
    const pages: ReceiptPage[] = Array.from({ length: slices }, (_, index) => {
      const from = Math.round(index * outputHeight / slices);
      const to = Math.round((index + 1) * outputHeight / slices);
      const offset = Math.max(0, from - 80);
      const end = Math.min(outputHeight, to + 80);
      return { from, to, offset, render() {
        const { canvas, context } = surface(outputWidth, end - offset);
        context.translate(-bounds.x * scale, -bounds.y * scale - offset);
        context.rotate(angle + rotation * Math.PI / 180);
        context.drawImage(bitmap, -bitmap.width * scale / 2, -bitmap.height * scale / 2, bitmap.width * scale, bitmap.height * scale);
        readjust(canvas, profile);
        return canvas;
      } };
    });
    retained = true;
    return { pages, close: () => bitmap.close() };
  } finally { if (!retained) bitmap.close(); }
}
