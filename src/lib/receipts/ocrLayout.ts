export interface OcrLine {
  text: string;
  confidence: number;
}

type Box = { x0: number; x1: number; y0: number; y1: number };
export type LocatedLine = OcrLine & { bbox: Box };
const AMOUNT_COLUMN = /^(?:[-+]?\d+(?:[.,]\d+)?\s*(?:кг|kg|г|g|гр|мл|ml|л|l|шт\.?|pcs)?\s*[xх×*]\s*)?-?\d+[.,]\d{2}(?:\s*=?\s*-?\d+[.,]\d{2})?\s*(?:₴|[АБВГДЕМAB])?\s*$/iu;

/** Align a separately detected numeric column with its actual printed row. */
export function orderReceiptLines(lines: readonly LocatedLine[], useCoordinates = false): OcrLine[] {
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
  if (!joined && !useCoordinates) return lines.map(({ text, confidence }) => ({ text: text.trim(), confidence: Math.round(confidence) }));
  return rows.map((parts) => ({
    text: parts.sort((a, b) => a.bbox.x0 - b.bbox.x0).map(({ text }) => text.trim()).join(' '),
    confidence: Math.round(Math.min(...parts.map(({ confidence }) => confidence))),
  }));
}

/** Lines duplicated in overlapping page margins are the same only if their boxes occupy the same print. */
export function mergeReceiptPages(pages: ReadonlyArray<{ offset: number; from: number; to: number; lines: readonly LocatedLine[] }>) {
  const margin = 10;
  const merged: Array<{ line: LocatedLine; page: number }> = [];
  pages.forEach(({ offset, from, to, lines }, page) => {
    for (const line of lines) {
      const bbox = { ...line.bbox, y0: line.bbox.y0 + offset, y1: line.bbox.y1 + offset };
      const center = (bbox.y0 + bbox.y1) / 2;
      if (center < from - margin || center >= to + margin) continue;
      const duplicate = merged.find(({ page: previousPage, line: other }) => {
        if (previousPage !== page - 1) return false;
        const a = other.bbox, b = bbox;
        const x = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const y = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        return x > 0.72 * Math.min(a.x1 - a.x0, b.x1 - b.x0) && y > 0.66 * Math.max(a.y1 - a.y0, b.y1 - b.y0);
      });
      const located = { ...line, bbox };
      if (!duplicate) merged.push({ line: located, page });
      else if (line.confidence > duplicate.line.confidence) duplicate.line = located;
    }
  });
  return orderReceiptLines(merged.map(({ line }) => line), true);
}
