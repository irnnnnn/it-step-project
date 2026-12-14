export interface OcrLine {
  text: string;
  confidence: number;
}

type Box = { x0: number; x1: number; y0: number; y1: number };
type LocatedLine = OcrLine & { bbox: Box };
const AMOUNT_COLUMN = /^(?:[-+]?\d+(?:[.,]\d+)?\s*(?:кг|kg|г|g|гр|мл|ml|л|l|шт\.?|pcs)?\s*[xх×*]\s*)?-?\d+[.,]\d{2}(?:\s*=?\s*-?\d+[.,]\d{2})?\s*(?:₴|[АБВГДЕМAB])?\s*$/iu;

/** Align a separately detected numeric column with its actual printed row. */
export function orderReceiptLines(lines: readonly LocatedLine[]): OcrLine[] {
  const rows: LocatedLine[][] = [];
  const ordered = [...lines].sort((a, b) => a.bbox.y0 + a.bbox.y1 - b.bbox.y0 - b.bbox.y1 || a.bbox.x0 - b.bbox.x0);
  let joined = false;
  for (const line of ordered) {
    const row = rows.at(-1);
    const last = row?.at(-1);
    if (row && last) {
      const a = last.bbox, b = line.bbox;
      const overlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      const compatible = Math.abs(a.y1 - b.y1) <= 0.45 * Math.max(a.y1 - a.y0, b.y1 - b.y0) &&
        overlap > 0 && row.every(({ bbox }) => bbox.x1 <= b.x0 || b.x1 <= bbox.x0);
      // Never join two parallel product fragments. One fragment must look like a numeric column.
      if (compatible && (AMOUNT_COLUMN.test(last.text.trim()) || AMOUNT_COLUMN.test(line.text.trim()))) {
        joined = true;
        row.push(line);
        continue;
      }
    }
    rows.push([line]);
  }
  if (!joined) return lines.map(({ text, confidence }) => ({ text: text.trim(), confidence: Math.round(confidence) }));
  return rows.map((parts) => ({
    text: parts.sort((a, b) => a.bbox.x0 - b.bbox.x0).map(({ text }) => text.trim()).join(' '),
    confidence: Math.round(Math.min(...parts.map(({ confidence }) => confidence))),
  }));
}
