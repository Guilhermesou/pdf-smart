import type { Verdict } from './detection';
import type { PDFDocumentProxy } from 'pdfjs-dist';
export type PageItem = {
  id: string;
  source: string | null;
  index: number;
  rotation: number;
  thumb: string;
  text: string;
  /** Text read by OCR during analysis, kept apart from the native text layer. */
  ocrText?: string;
  ink: number;
  interiorInk?: number;
  verdict?: Verdict;
};
export type Source = {
  name: string;
  file: File;
  doc: PDFDocumentProxy;
  destroy: () => Promise<void>;
  /** The disk file can no longer be read; export copies bytes from `doc` instead. */
  unreadable?: boolean;
};
export type AnalysisProgress = {
  current: number;
  completed: number;
  total: number;
  page: PageItem;
  stage: string;
  pageProgress?: number;
  elapsedSeconds?: number;
  cachedPages?: number;
  timings?: {
    renderMs: number;
    setupMs: number;
    ocrMs: number;
    visualMs: number;
  };
  ocrDiagnostics?: import('./ocr').OcrDiagnostics;
};

export type AnalysisOptions = {
  ocr: boolean;
  tolerance: number;
  ignoreBorders?: boolean;
  scanMode?: boolean;
  bypassCache?: boolean;
};
