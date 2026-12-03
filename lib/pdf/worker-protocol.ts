import type { ExportPageRef, ExportProgress } from './runtime';

export type PageNumberingOptions = {
  enabled: boolean;
  format?: 'fls' | 'page_of_total' | 'simple';
  prefix?: string;
  startAt?: number;
  position?: 'top-right' | 'bottom-right' | 'bottom-center';
  fontSize?: number;
};

export type WatermarkOptions = {
  enabled: boolean;
  text: string;
  opacity?: number;
  fontSize?: number;
  color?: 'gray' | 'red';
};

export type ExportRequest = {
  type: 'export';
  pages: ExportPageRef[];
  sources: Record<string, Blob | Uint8Array>;
  reuseSource?: boolean;
  numbering?: PageNumberingOptions;
  watermark?: WatermarkOptions;
  normalizeA4?: boolean;
};
export type CompressionRequest =
  | { type: 'start' }
  | {
      type: 'page';
      jpeg: ArrayBuffer | Uint8Array;
      width: number;
      height: number;
    }
  | { type: 'save' };
export type OcrAssets = {
  workerPath: string;
  corePath: string;
  langPath: string;
  languages?: string;
};
export type OcrRequest =
  | { type: 'ocr-start'; assets: OcrAssets }
  | {
      type: 'ocr-recognize';
      image: string;
      /** Also return each word with its box, for a searchable text layer. */
      words?: boolean;
      /** Let Tesseract straighten slightly skewed scans before reading. */
      rotateAuto?: boolean;
    }
  | {
      type: 'ocr-parameters';
      parameters: { tessedit_pageseg_mode: import('tesseract.js').PSM };
    };
export type WorkerRequest = ExportRequest | CompressionRequest | OcrRequest;
export type WorkerResponse =
  | { type: 'progress'; progress: ExportProgress }
  | { type: 'ready'; ready: true }
  | { type: 'result'; bytes: Uint8Array }
  | { type: 'error'; error: string }
  | { type: 'ocr-progress'; stage: string; percent: number }
  | { type: 'ocr-result'; data: OcrResultData };
export type OcrWord = {
  text: string;
  /** x0, y0, x1, y1 in image pixels. */
  bbox: [number, number, number, number];
  confidence: number;
};
export type OcrResultData = {
  text: string;
  confidence: number;
  words?: OcrWord[];
  /** Skew Tesseract corrected before reading, when asked to. */
  rotateRadians?: number;
};
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const integer = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
const MARK_KINDS = new Set([
  'text',
  'highlight',
  'redact',
  'ink',
  'shape',
  'image',
  'signature',
]);
function isMarkup(value: unknown) {
  return (
    record(value) &&
    positive(value.width) &&
    positive(value.height) &&
    Array.isArray(value.items) &&
    value.items.every(
      (item) => record(item) && MARK_KINDS.has(String(item.kind)),
    )
  );
}

export function isExportRequest(value: unknown): value is ExportRequest {
  if (
    !record(value) ||
    value.type !== 'export' ||
    !Array.isArray(value.pages) ||
    !record(value.sources)
  )
    return false;
  if (value.reuseSource !== undefined && typeof value.reuseSource !== 'boolean')
    return false;
  if (value.numbering !== undefined && !record(value.numbering))
    return false;
  if (value.watermark !== undefined && !record(value.watermark))
    return false;
  if (value.normalizeA4 !== undefined && typeof value.normalizeA4 !== 'boolean')
    return false;
  return (
    value.pages.every(
      (page) =>
        record(page) &&
        (page.source === null || typeof page.source === 'string') &&
        integer(page.index) &&
        typeof page.rotation === 'number' &&
        Number.isFinite(page.rotation) &&
        page.rotation % 90 === 0 &&
        (page.markup === undefined || isMarkup(page.markup)) &&
        (page.textLayer === undefined ||
          (record(page.textLayer) && Array.isArray(page.textLayer.words))) &&
        (page.raster === undefined ||
          (record(page.raster) &&
            page.raster.jpeg instanceof Uint8Array &&
            positive(page.raster.width) &&
            positive(page.raster.height))),
    ) &&
    Object.values(value.sources).every(
      (file) => file instanceof Blob || file instanceof Uint8Array,
    )
  );
}
export function isCompressionRequest(
  value: unknown,
): value is CompressionRequest {
  if (!record(value)) return false;
  if (value.type === 'start' || value.type === 'save') return true;
  return (
    value.type === 'page' &&
    (value.jpeg instanceof ArrayBuffer || value.jpeg instanceof Uint8Array) &&
    typeof value.width === 'number' &&
    Number.isFinite(value.width) &&
    value.width > 0 &&
    typeof value.height === 'number' &&
    Number.isFinite(value.height) &&
    value.height > 0
  );
}
export function isOcrRequest(value: unknown): value is OcrRequest {
  if (!record(value)) return false;
  switch (value.type) {
    case 'ocr-start': {
      const assets = value.assets;
      return (
        record(assets) &&
        ['workerPath', 'corePath', 'langPath'].every(
          (key) => typeof assets[key] === 'string',
        ) &&
        (assets.languages === undefined ||
          (typeof assets.languages === 'string' &&
            /^(?:por|eng)(?:\+(?:por|eng))?$/.test(assets.languages)))
      );
    }
    case 'ocr-recognize':
      return (
        (value.words === undefined || typeof value.words === 'boolean') &&
        (value.rotateAuto === undefined ||
          typeof value.rotateAuto === 'boolean') &&
        typeof value.image === 'string' &&
        value.image.startsWith('data:image/png;base64,') &&
        value.image.length <= 24_000_000
      );
    case 'ocr-parameters':
      return (
        record(value.parameters) &&
        typeof value.parameters.tessedit_pageseg_mode === 'string' &&
        /^(?:[0-9]|1[0-3])$/.test(value.parameters.tessedit_pageseg_mode)
      );
    default:
      return false;
  }
}
export function isWorkerResponse(value: unknown): value is WorkerResponse {
  if (!record(value)) return false;
  switch (value.type) {
    case 'ocr-progress':
      return (
        typeof value.stage === 'string' &&
        typeof value.percent === 'number' &&
        Number.isFinite(value.percent) &&
        value.percent >= 0 &&
        value.percent <= 100
      );
    case 'ocr-result':
      return (
        record(value.data) &&
        typeof value.data.text === 'string' &&
        typeof value.data.confidence === 'number' &&
        Number.isFinite(value.data.confidence) &&
        value.data.confidence >= 0 &&
        value.data.confidence <= 100 &&
        (value.data.words === undefined || Array.isArray(value.data.words))
      );
    case 'ready':
      return value.ready === true;
    case 'result':
      return value.bytes instanceof Uint8Array && value.bytes.length > 0;
    case 'error':
      return typeof value.error === 'string';
    case 'progress': {
      const progress = value.progress;
      return (
        record(progress) &&
        ['loading', 'copying', 'saving'].includes(String(progress.phase)) &&
        integer(progress.completed) &&
        integer(progress.total) &&
        progress.total > 0 &&
        progress.completed <= progress.total
      );
    }
    default:
      return false;
  }
}
