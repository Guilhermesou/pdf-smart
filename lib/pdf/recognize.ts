/**
 * Full-page OCR for "Reconhecer texto": reads each page and returns its words with
 * their boxes, so export can lay an invisible text layer over the image and search
 * can find the words. The page itself is never changed here.
 */
import { createOcrWorker, type OcrEngine } from './ocr';
import { apply, displayMatrix, invert } from './markup';
import type { TextLayer, TextLayerWord } from './markup';
import type { PageItem } from './types';

export type RecognizeOptions = {
  /** Tesseract language codes joined by "+", e.g. "por+eng". */
  languages: string;
  /** Fix slight skew and pages scanned sideways or upside down. */
  straighten: boolean;
};

export type RecognizeProgress = {
  /** Position of the page being read within the job, from 0. */
  index: number;
  total: number;
  page: PageItem;
  /** Progress within the current page, 0–100. */
  percent: number;
};

export type RecognizedPage = {
  page: PageItem;
  text: string;
  layer: TextLayer;
  /** Extra rotation that makes the page read upright, when straightening found one. */
  rotation?: number;
};

type Renderer = {
  renderPage: (page: PageItem, width?: number) => Promise<HTMLCanvasElement>;
  pageSize: (page: PageItem) => Promise<[number, number]>;
  signal: AbortSignal;
};

const MAX_WIDTH = 2400;
/** Below this mean confidence a page may be sideways or upside down. */
const DOUBTFUL = 55;

function rotated(canvas: HTMLCanvasElement, rotation: number) {
  const out = document.createElement('canvas');
  const swap = rotation % 180 !== 0;
  out.width = swap ? canvas.height : canvas.width;
  out.height = swap ? canvas.width : canvas.height;
  const ctx = out.getContext('2d')!;
  const m = displayMatrix(rotation, canvas.width, canvas.height);
  ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  ctx.drawImage(canvas, 0, 0);
  return out;
}

/** Word boxes from an image shown with `rotation`, back to the base frame, 0–1. */
function toLayer(
  words: { text: string; bbox: [number, number, number, number]; confidence: number }[],
  rotation: number,
  width: number,
  height: number,
): TextLayer {
  const back = invert(displayMatrix(rotation, width, height));
  const out: TextLayerWord[] = [];
  for (const word of words) {
    const t = word.text.trim();
    if (!t || word.confidence < 20) continue;
    const [x0, y0, x1, y1] = word.bbox;
    const [ax, ay] = apply(back, x0, y0);
    const [bx, by] = apply(back, x1, y1);
    out.push({
      t,
      x: Math.min(ax, bx) / width,
      y: Math.min(ay, by) / height,
      w: Math.abs(bx - ax) / width,
      h: Math.abs(by - ay) / height,
    });
  }
  return { words: out };
}

export async function recognizePages(
  pages: PageItem[],
  options: RecognizeOptions,
  renderer: Renderer,
  onProgress: (progress: RecognizeProgress) => void,
  cancel: { current: boolean },
  onPage: (result: RecognizedPage) => void,
) {
  let engine: OcrEngine | undefined;
  let done = 0;
  let failed = 0;
  try {
    for (const [index, page] of pages.entries()) {
      if (cancel.current || renderer.signal.aborted) break;
      const report = (percent: number) =>
        onProgress({ index, total: pages.length, page, percent });
      report(0);
      if (!page.source) continue;
      try {
        if (!engine) {
          engine = await createOcrWorker(
            (_stage, percent) => report(Math.min(99, percent)),
            renderer.signal,
            options.languages,
          );
          // Whole pages read best with automatic layout analysis.
          await engine.setParameters({
            tessedit_pageseg_mode: '3' as import('tesseract.js').PSM,
          });
        }
        const base = { ...page, rotation: 0 };
        const [width] = await renderer.pageSize(base);
        const canvas = await renderer.renderPage(
          base,
          Math.min(MAX_WIDTH, Math.round(width * 2.5)),
        );
        try {
          const read = (image: HTMLCanvasElement) =>
            engine!.recognize(image, {
              words: true,
              rotateAuto: options.straighten,
            });
          let best = { rotation: 0, result: await read(canvas) };
          if (options.straighten && best.result.data.confidence < DOUBTFUL) {
            for (const rotation of [180, 90, 270]) {
              if (cancel.current) break;
              const turned = rotated(canvas, rotation);
              try {
                const result = await read(turned);
                if (result.data.confidence > best.result.data.confidence + 12)
                  best = { rotation, result };
              } finally {
                turned.width = 0;
              }
            }
          }
          const layer = toLayer(
            best.result.data.words ?? [],
            best.rotation,
            canvas.width,
            canvas.height,
          );
          onPage({
            page,
            text: best.result.data.text,
            layer,
            ...(best.rotation ? { rotation: best.rotation } : {}),
          });
          done++;
        } finally {
          canvas.width = 0;
        }
      } catch (error) {
        if (renderer.signal.aborted) throw error;
        failed++;
        // A broken engine is replaced for the next page.
        await engine?.terminate().catch(() => {});
        engine = undefined;
      }
      report(100);
    }
  } finally {
    await engine?.terminate().catch(() => {});
  }
  return { done, failed };
}
