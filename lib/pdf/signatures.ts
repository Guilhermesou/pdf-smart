/**
 * Visual check of signature fields: a thin, isolated horizontal line with a label
 * underneath (a name, "CONTRATANTE", a CPF) is a field; ink right above it means
 * it was signed. This looks at pixels only. It doesn't read or validate digital
 * certificates, and it can miss fields drawn differently.
 */
import type { PageItem } from './types';

/** A field, normalized to 0–1 of the page's base frame. */
export type SignatureField = {
  /** Left end and top of the line. */
  x: number;
  y: number;
  /** Length of the line. */
  w: number;
  /** Height of the signing area above the line. */
  h: number;
  signed: boolean;
};

const DARK = 150;
const ZONE = 0.06;

type Line = { x0: number; x1: number; top: number; bottom: number };

/** `gray` holds one luma byte per pixel, row by row. */
export function findSignatureFields(
  gray: Uint8Array,
  width: number,
  height: number,
): SignatureField[] {
  const dark = (x: number, y: number) => gray[y * width + x] < DARK;
  const darkShare = (x0: number, x1: number, y0: number, y1: number) => {
    y0 = Math.max(0, Math.round(y0));
    y1 = Math.min(height - 1, Math.round(y1));
    x0 = Math.max(0, Math.round(x0));
    x1 = Math.min(width - 1, Math.round(x1));
    if (x1 < x0 || y1 < y0) return 0;
    let count = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) if (dark(x, y)) count++;
    return count / ((x1 - x0 + 1) * (y1 - y0 + 1));
  };

  // 1. Long dark runs per row, bridging small gaps (dotted or scanned lines).
  const minRun = width * 0.15;
  const maxRun = width * 0.75;
  const runs: { y: number; x0: number; x1: number }[] = [];
  for (let y = Math.round(height * 0.04); y < height * 0.98; y++) {
    let start = -1,
      last = -1;
    for (let x = 0; x <= width; x++) {
      const on = x < width && dark(x, y);
      if (on) {
        if (start < 0) start = x;
        last = x;
      } else if (start >= 0 && x - last > 3) {
        const length = last - start + 1;
        if (length >= minRun && length <= maxRun) runs.push({ y, x0: start, x1: last });
        start = -1;
      }
    }
  }

  // 2. Rows of the same run make one line; thick ones are bars or boxes.
  const lines: Line[] = [];
  for (const run of runs) {
    const line = lines.find(
      (l) =>
        run.y - l.bottom <= 1 &&
        Math.abs(run.x0 - l.x0) < 8 &&
        Math.abs(run.x1 - l.x1) < 8,
    );
    if (line) {
      line.bottom = run.y;
      line.x0 = Math.min(line.x0, run.x0);
      line.x1 = Math.max(line.x1, run.x1);
    } else lines.push({ x0: run.x0, x1: run.x1, top: run.y, bottom: run.y });
  }
  const maxThickness = Math.max(4, height * 0.005);
  const candidates = lines.filter((l) => l.bottom - l.top + 1 <= maxThickness);

  const fields: SignatureField[] = [];
  for (const line of candidates) {
    const span = line.x1 - line.x0;
    const inset = span * 0.1;
    // Stacked rules close together are tables or form rows, not signature lines.
    const stacked = candidates.some(
      (other) =>
        other !== line &&
        Math.abs(other.top - line.top) < height * 0.045 &&
        Math.min(other.x1, line.x1) - Math.max(other.x0, line.x0) > span * 0.5,
    );
    if (stacked) continue;
    // Table borders: a vertical rule at either end.
    const vertical = [line.x0, line.x1].some(
      (x) =>
        darkShare(x - 1, x + 1, line.top - height * 0.02, line.top - 2) > 0.6 ||
        darkShare(x - 1, x + 1, line.bottom + 2, line.bottom + height * 0.02) > 0.6,
    );
    if (vertical) continue;
    // Blanks inside a sentence ("de ______ de") have words right next to them.
    const sideGap = width * 0.02;
    const besideBand = [line.top - height * 0.012, line.bottom];
    const crowded =
      darkShare(line.x0 - sideGap - 4, line.x0 - 4, besideBand[0], besideBand[1]) > 0.02 ||
      darkShare(line.x1 + 4, line.x1 + sideGap + 4, besideBand[0], besideBand[1]) > 0.02;
    if (crowded) continue;
    // A label under the line.
    const label = darkShare(
      line.x0 + inset,
      line.x1 - inset,
      line.bottom + 3,
      line.bottom + height * 0.035,
    );
    if (label < 0.004) continue;

    const zoneTop = line.top - height * ZONE;
    const lower = darkShare(line.x0, line.x1, line.top - height * ZONE * 0.66, line.top - 3);
    const touching = darkShare(line.x0, line.x1, line.top - 4, line.top - 1);
    let signed = false;
    if (lower >= 0.0015) {
      // Height of the ink above the line: signatures are taller than a line of text.
      let first = -1;
      for (let y = Math.round(zoneTop); y < line.top - 2; y++) {
        if (darkShare(line.x0, line.x1, y, y) > 0.002) {
          first = y;
          break;
        }
      }
      const extent = first < 0 ? 0 : (line.top - first) / height;
      if (extent >= 0.015 || touching > 0.03) signed = true;
      // Small, text-like ink right above the line: not a signing area.
      else continue;
    }
    fields.push({
      x: line.x0 / width,
      y: line.top / height,
      w: span / width,
      h: ZONE,
      signed,
    });
  }
  return fields;
}

export type SignatureCheck = { page: PageItem; fields: SignatureField[] };

export async function checkSignatures(
  pages: PageItem[],
  renderer: {
    renderPage: (page: PageItem, width?: number) => Promise<HTMLCanvasElement>;
    signal: AbortSignal;
  },
  onProgress: (index: number, total: number, page: PageItem) => void,
  cancel: { current: boolean },
  onPage: (result: SignatureCheck) => void,
) {
  let done = 0;
  for (const [index, page] of pages.entries()) {
    if (cancel.current || renderer.signal.aborted) break;
    onProgress(index, pages.length, page);
    if (!page.source) {
      onPage({ page, fields: [] });
      done++;
      continue;
    }
    const canvas = await renderer.renderPage({ ...page, rotation: 0 }, 1000);
    try {
      const { width, height } = canvas;
      const data = canvas
        .getContext('2d', { willReadFrequently: true })!
        .getImageData(0, 0, width, height).data;
      const gray = new Uint8Array(width * height);
      for (let i = 0, j = 0; i < data.length; i += 4, j++)
        gray[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
      onPage({ page, fields: findSignatureFields(gray, width, height) });
      done++;
    } finally {
      canvas.width = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return { done };
}
