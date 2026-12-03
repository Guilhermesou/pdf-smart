import { requestWorker } from './worker-client';
import type { OcrAssets, OcrResultData } from './worker-protocol';
export type { OcrAssets } from './worker-protocol';

export type OcrDiagnostics = {
  tesseractCalls: number;
  tesseractMs: number;
};
export const emptyOcrDiagnostics = (): OcrDiagnostics => ({
  tesseractCalls: 0,
  tesseractMs: 0,
});
export type OcrEngine = {
  diagnostics?: () => OcrDiagnostics;
  recognize: (
    canvas: HTMLCanvasElement,
    options?: { words?: boolean; rotateAuto?: boolean },
  ) => Promise<{ data: OcrResultData }>;
  setParameters: (parameters: {
    tessedit_pageseg_mode: import('tesseract.js').PSM;
  }) => Promise<unknown>;
  terminate: () => Promise<unknown>;
};

async function createWebOcrWorker(
  onProgress: (stage: string, percent: number) => void,
  signal: AbortSignal,
  languages?: string,
  assets: OcrAssets = {
    workerPath: new URL('/ocr/worker.min.js', window.location.origin).href,
    corePath: new URL('/ocr/core', window.location.origin).href,
    langPath: new URL('/ocr/lang', window.location.origin).href,
  },
): Promise<OcrEngine> {
  if (signal.aborted) throw new Error('Operação encerrada.');
  const host = new Worker(new URL('./ocr.worker.ts', import.meta.url), {
    type: 'module',
  });
  let available = true;
  const request = async (
    data: import('./worker-protocol').OcrRequest,
    expected: 'ready' | 'ocr-result',
  ) => {
    if (!available) throw new Error('O motor OCR foi encerrado nesta análise.');
    try {
      return await requestWorker(host, data, {
        expected,
        signal,
        timeoutMs: 30_000,
        ocrProgress: onProgress,
      });
    } catch (error) {
      available = false;
      throw error;
    }
  };
  try {
    await request(
      { type: 'ocr-start', assets: languages ? { ...assets, languages } : assets },
      'ready',
    );
    const stats = emptyOcrDiagnostics();
    return {
      recognize: async (canvas, options = {}) => {
        if (!available)
          throw new Error('O motor OCR foi encerrado nesta análise.');
        const started = performance.now();
        stats.tesseractCalls++;
        try {
          // Encoding is bounded by the analysis canvas size and avoids a missing toBlob callback.
          const result = await request(
            {
              type: 'ocr-recognize',
              image: canvas.toDataURL('image/png'),
              ...options,
            },
            'ocr-result',
          );
          if (result.type !== 'ocr-result')
            throw new Error('Leitura OCR indisponível.');
          return { data: result.data };
        } finally {
          stats.tesseractMs += performance.now() - started;
        }
      },
      setParameters: (parameters) =>
        request({ type: 'ocr-parameters', parameters }, 'ready'),
      terminate: async () => {
        available = false;
        host.terminate();
      },
      diagnostics: () => ({ ...stats }),
    };
  } catch (error) {
    host.terminate();
    throw error;
  }
}

/** Local Tesseract/WASM OCR, the same engine on desktop and web. */
export function createOcrWorker(
  onProgress: (stage: string, percent: number) => void,
  signal = new AbortController().signal,
  languages?: string,
): Promise<OcrEngine> {
  return createWebOcrWorker(onProgress, signal, languages);
}
