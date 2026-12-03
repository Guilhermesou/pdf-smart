'use client';
import { useLayoutEffect, useRef, useState } from 'react';
import { describeError } from '@/lib/pdf/runtime';
import type { PageItem } from '@/lib/pdf/types';
import type { TextLayer } from '@/lib/pdf/markup';
import type { EditorServices } from '../model/editor-services';
import { contentKey } from '../model/document';
import type { Notify } from './notice';

export type OcrScope = 'missing' | 'selected' | 'all';
export type OcrLanguage = 'por' | 'eng';
export type RecognizedText = { text: string; layer: TextLayer };
export type OcrJob = {
  /** Position of the page being read in the job, from 0. */
  index: number;
  total: number;
  /** Position of that page in the document, from 1. */
  pageNumber: number;
  percent: number;
};

type Props = {
  pages: PageItem[];
  selected: Set<string>;
  services: Pick<EditorServices, 'recognizeText'>;
  /** Applies page rotations found while straightening, as one undoable edit. */
  rotatePages: (rotations: Map<string, number>) => void;
  notify: Notify;
};

/**
 * Runs apart from the editor's operation lock, so the user can keep editing while
 * pages are read. Results are keyed by source page, so later edits don't lose them.
 */
export function useTextRecognition({
  pages,
  selected,
  services,
  rotatePages,
  notify,
}: Props) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<OcrScope>('missing');
  const [languages, setLanguages] = useState<OcrLanguage[]>(['por']);
  const [straighten, setStraighten] = useState(true);
  const [job, setJob] = useState<OcrJob | null>(null);
  const [recognized, setRecognized] = useState<Map<string, RecognizedText>>(
    () => new Map(),
  );
  const cancel = useRef(false);
  const latestPages = useRef(pages);
  useLayoutEffect(() => {
    latestPages.current = pages;
  });

  const hasText = (page: PageItem) =>
    !!page.text.trim() || recognized.has(contentKey(page));
  /** Scanned pages: from a file, with no text layer and none recognized yet. */
  const missing = pages.filter((page) => page.source && !hasText(page));
  const selectedPages = pages.filter(
    (page) => selected.has(page.id) && page.source,
  );
  const readable = pages.filter((page) => page.source);
  const targets =
    scope === 'missing' ? missing : scope === 'selected' ? selectedPages : readable;
  const numberOf = (page: PageItem) =>
    latestPages.current.findIndex((p) => p.id === page.id) + 1;

  const toggleLanguage = (language: OcrLanguage) =>
    setLanguages((current) =>
      current.includes(language)
        ? current.length > 1
          ? current.filter((l) => l !== language)
          : current
        : [...current, language],
    );

  const openDialog = () => {
    if (!job) setScope(missing.length ? 'missing' : selected.size ? 'selected' : 'all');
    setOpen(true);
  };

  async function start() {
    if (job || !targets.length) return;
    const list = targets;
    cancel.current = false;
    const rotations = new Map<string, number>();
    const first = list[0];
    setJob({ index: 0, total: list.length, pageNumber: numberOf(first), percent: 0 });
    try {
      const result = await services.recognizeText(
        list,
        { languages: languages.join('+'), straighten },
        ({ index, total, page, percent }) =>
          setJob({ index, total, pageNumber: numberOf(page), percent }),
        cancel,
        ({ page, text, layer, rotation }) => {
          setRecognized((current) =>
            new Map(current).set(contentKey(page), { text, layer }),
          );
          if (rotation !== undefined && rotation !== page.rotation)
            rotations.set(page.id, rotation);
        },
      );
      if (rotations.size) rotatePages(rotations);
      const turned = rotations.size
        ? ` ${rotations.size} ${rotations.size === 1 ? 'página foi endireitada' : 'páginas foram endireitadas'}.`
        : '';
      if (cancel.current)
        notify(`Reconhecimento interrompido. ${result.done} páginas já têm texto.${turned}`);
      else if (result.failed)
        notify(
          `Texto reconhecido em ${result.done} páginas. ${result.failed} não puderam ser lidas.${turned}`,
          'error',
        );
      else
        notify(
          `Texto reconhecido em ${result.done} ${result.done === 1 ? 'página' : 'páginas'}. Agora dá para buscar, selecionar e copiar.${turned}`,
          'success',
        );
    } catch (error) {
      notify(describeError(error, 'Não foi possível reconhecer o texto.'), 'error');
    } finally {
      setJob(null);
      setOpen(false);
    }
  }

  const stop = () => {
    cancel.current = true;
  };

  /** Text found for a page, for search and export. */
  const recognizedFor = (page: PageItem) => recognized.get(contentKey(page));

  const reset = () => {
    cancel.current = true;
    setRecognized(new Map());
    setOpen(false);
  };

  return {
    open,
    setOpen,
    openDialog,
    scope,
    setScope,
    languages,
    toggleLanguage,
    straighten,
    setStraighten,
    job,
    missing,
    selectedPages,
    readable,
    targets,
    start,
    stop,
    recognized,
    recognizedFor,
    reset,
  };
}
