'use client';
import { useState } from 'react';
import {
  paintBeforeWork,
  exportMessage,
  describeError,
} from '@/lib/pdf/runtime';
import type { PageItem } from '@/lib/pdf/types';
import {
  COMPRESSION_LEVELS,
  type CompressionLevel,
} from '@/lib/pdf/compression-levels';
import type { EditorServices, SaveOutcome } from '../model/editor-services';
import type { Notify } from './notice';
import type { EditorAction } from './use-editor-operation';

const savedTo = (outcome: SaveOutcome) =>
  outcome.status === 'saved' && outcome.path ? ` Salvo em: ${outcome.path}` : '';

export type DocumentExportProps = {
  pages: PageItem[];
  selected: Set<string>;
  name: string;
  exportPdf: EditorServices['exportPdf'];
  exportPdfParts: EditorServices['exportPdfParts'];
  compressPages: EditorServices['compressPages'];
  saveBytes: EditorServices['saveBytes'];
  locked: React.RefObject<boolean>;
  cancel: React.RefObject<boolean>;
  beginOperation: (
    kind: 'export' | 'compress',
    message: string,
    source?: EditorAction,
  ) => boolean;
  finishOperation: () => void;
  setBusy: (msg: string) => void;
  notify: Notify;
  setAnalysisProgress: (val: null) => void;
};

export function useDocumentExport({
  pages,
  selected,
  name,
  exportPdf,
  exportPdfParts,
  compressPages,
  saveBytes,
  locked,
  cancel,
  beginOperation,
  finishOperation,
  setBusy,
  notify,
  setAnalysisProgress,
}: DocumentExportProps) {
  const [toolDialog, setToolDialog] = useState<'split' | 'compress' | null>(null);
  const [splitEvery, setSplitEvery] = useState('');
  const [rasterAccepted, setRasterAccepted] = useState(false);
  const [numberingEnabled, setNumberingEnabled] = useState(false);
  const [numberingFormat, setNumberingFormat] = useState<'fls' | 'page_of_total' | 'simple'>('fls');
  const [numberingStart, setNumberingStart] = useState('1');
  const [watermarkEnabled, setWatermarkEnabled] = useState(false);
  const [watermarkText, setWatermarkText] = useState('CONFIDENCIAL');
  const [watermarkColor, setWatermarkColor] = useState<'gray' | 'red'>('gray');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.18);
  const [normalizeA4Enabled, setNormalizeA4Enabled] = useState(false);
  const [compressionLevel, setCompressionLevel] =
    useState<CompressionLevel>('balanced');
  /** Split and compress act on the selection when there is one, unless the user picks the whole document. */
  const [wholeDocument, setWholeDocument] = useState(false);

  const selectedPages = pages.filter((p) => selected.has(p.id));
  const onSelection = selected.size > 0 && !wholeDocument;
  /** Pages the split/compress tools work on, and the file name suffix that says so. */
  const target = onSelection ? selectedPages : pages;
  const targetSuffix = onSelection ? '-selecionadas' : '';

  const openTool = (tool: 'split' | 'compress' | null) => {
    setWholeDocument(false);
    if (tool === 'compress') setRasterAccepted(false);
    setToolDialog(tool);
  };

  async function splitPdf(rest: boolean) {
    if (locked.current) return;
    if (
      !beginOperation(
        'export',
        'Separando páginas…',
        rest ? 'split-rest' : 'split-selected',
      )
    )
      return;
    setAnalysisProgress(null);
    try {
      await paintBeforeWork();
      const subset = pages.filter((p) =>
        rest ? !selected.has(p.id) : selected.has(p.id),
      );
      if (!subset.length)
        throw new Error('Selecione um grupo de páginas primeiro.');
      const bytes = await exportPdf(subset, (p) => setBusy(exportMessage(p)));
      setBusy('Salvando PDF…');
      const saved = await saveBytes(
        bytes,
        `${name}-${rest ? 'restantes' : 'selecionadas'}.pdf`,
      );
      if (saved.status === 'cancelled') notify('Salvamento cancelado.');
      else
        notify(
          `${subset.length} páginas exportadas em arquivo separado.${savedTo(saved)}`,
          'success',
        );
    } catch (e) {
      notify(describeError(e, 'Não foi possível dividir o PDF.'), 'error');
    } finally {
      finishOperation();
    }
  }

  async function splitPdfEvery() {
    const every = Number(splitEvery);
    if (!Number.isSafeInteger(every) || every < 1) {
      notify('Informe uma quantidade de páginas válida para cada parte.', 'error');
      return;
    }
    if (locked.current) return;
    if (!beginOperation('export', 'Separando páginas…', 'split-every')) return;
    setAnalysisProgress(null);
    try {
      await paintBeforeWork();
      let skipped = 0;
      const source = target;
      const prefix = `${name}${targetSuffix}`;
      const partCount = Math.ceil(source.length / every);
      await exportPdfParts(
        source,
        every,
        async (bytes, part) => {
          setBusy(`Salvando parte ${part}/${partCount}…`);
          const saved = await saveBytes(
            bytes,
            `${prefix}-parte-${String(part).padStart(3, '0')}.pdf`,
          );
          if (saved.status === 'cancelled') skipped++;
        },
        (progress, part) =>
          setBusy(`Parte ${part}/${partCount} · ${exportMessage(progress)}`),
      );
      notify(
        `${source.length} páginas divididas em ${partCount} ${partCount === 1 ? 'arquivo' : 'arquivos'}.` +
          (skipped ? ` ${skipped} não foram salvos (cancelado).` : ''),
        skipped === partCount ? 'info' : 'success',
      );
    } catch (e) {
      notify(describeError(e, 'Não foi possível dividir o PDF.'), 'error');
    } finally {
      finishOperation();
    }
  }

  async function splitByBlankSeparators() {
    if (locked.current) return;
    const source = target;
    const prefix = `${name}${targetSuffix}`;
    const blankIndices = new Set<number>();
    source.forEach((p, idx) => {
      if (
        p.verdict?.kind === 'blank' ||
        (p.ink === 0 && !p.text && p.source !== null)
      ) {
        blankIndices.add(idx);
      }
    });

    if (!blankIndices.size) {
      notify(
        'Nenhuma folha em branco detectada. Execute a detecção antes de dividir.',
      );
      return;
    }

    if (
      !beginOperation('export', 'Separando por páginas em branco…', 'split-blank')
    )
      return;
    setAnalysisProgress(null);

    try {
      await paintBeforeWork();
      const parts: PageItem[][] = [];
      let currentPart: PageItem[] = [];

      for (let i = 0; i < source.length; i++) {
        if (blankIndices.has(i)) {
          if (currentPart.length > 0) {
            parts.push(currentPart);
            currentPart = [];
          }
        } else {
          currentPart.push(source[i]);
        }
      }
      if (currentPart.length > 0) {
        parts.push(currentPart);
      }

      if (!parts.length) {
        throw new Error(
          onSelection
            ? 'Todas as páginas selecionadas foram identificadas como em branco.'
            : 'Todas as páginas do documento foram identificadas como em branco.',
        );
      }

      for (let i = 0; i < parts.length; i++) {
        const partNum = i + 1;
        setBusy(`Exportando documento ${partNum}/${parts.length}…`);
        const bytes = await exportPdf(parts[i], (p) =>
          setBusy(`Documento ${partNum}/${parts.length} · ${exportMessage(p)}`),
        );
        setBusy(`Salvando documento ${partNum}/${parts.length}…`);
        await saveBytes(
          bytes,
          `${prefix}-documento-${String(partNum).padStart(2, '0')}.pdf`,
        );
      }

      notify(
        `${source.length} páginas divididas em ${parts.length} documentos (removidas ${blankIndices.size} folhas em branco).`,
        'success',
      );
      setToolDialog(null);
    } catch (e) {
      notify(describeError(e, 'Não foi possível separar o PDF.'), 'error');
    } finally {
      finishOperation();
    }
  }

  async function compressPdf() {
    if (locked.current || !rasterAccepted) return;
    if (!beginOperation('compress', 'Comprimindo…')) return;
    setAnalysisProgress(null);
    try {
      await paintBeforeWork();
      const source = target;
      const { width, quality } = COMPRESSION_LEVELS[compressionLevel];
      const bytes = await compressPages(source, setBusy, () => cancel.current, {
        width,
        quality,
      });
      const baseline = await exportPdf(source, (p) => setBusy(exportMessage(p)));
      if (cancel.current) throw new Error('Compressão cancelada.');
      const smaller = bytes.length < baseline.length;
      setBusy('Salvando PDF…');
      const saved = await saveBytes(
        smaller ? bytes : baseline,
        `${name}${targetSuffix}-${smaller ? 'comprimido' : 'otimizado'}.pdf`,
      );
      if (saved.status === 'cancelled') {
        notify('Salvamento cancelado.');
        return;
      }
      notify(
        (smaller
          ? `PDF reduzido em ${Math.round((1 - bytes.length / baseline.length) * 100)}% (${(baseline.length / 1048576).toFixed(1)} → ${(bytes.length / 1048576).toFixed(1)} MB).`
          : 'A compressão não reduziu o tamanho. Foi exportada a versão que preserva o conteúdo.') +
          savedTo(saved),
        'success',
      );
      setToolDialog(null);
    } catch (e) {
      notify(describeError(e, 'Não foi possível comprimir o PDF.'), 'error');
    } finally {
      finishOperation();
    }
  }

  /** Exports the selected pages when `onlySelected`, otherwise the whole document. */
  function download(onlySelected = false) {
    return onlySelected
      ? exportPages(selectedPages, 'selecionadas', 'export-selected', 'páginas selecionadas')
      : exportPages(pages, 'editado', 'export', 'páginas');
  }

  /** Exports some pages, in document order, to `<name>-<suffix>.pdf`. */
  async function exportPages(
    source: PageItem[],
    suffix: string,
    action: EditorAction = 'export',
    noun = 'páginas',
  ) {
    if (locked.current || !source.length) return;
    if (!beginOperation('export', 'Gerando seu PDF…', action)) return;
    setAnalysisProgress(null);
    try {
      await paintBeforeWork();
      const numbering = numberingEnabled
        ? {
            enabled: true,
            format: numberingFormat,
            startAt: Math.max(1, parseInt(numberingStart, 10) || 1),
          }
        : undefined;
      const watermark =
        watermarkEnabled && watermarkText.trim()
          ? {
              enabled: true,
              text: watermarkText.trim(),
              color: watermarkColor,
              opacity: watermarkOpacity,
            }
          : undefined;
      const bytes = await exportPdf(
        source,
        (p) => setBusy(exportMessage(p)),
        undefined,
        numbering,
        watermark,
        normalizeA4Enabled,
      );
      setBusy('Salvando PDF…');
      const saved = await saveBytes(bytes, `${name}-${suffix}.pdf`);
      if (saved.status === 'cancelled') notify('Exportação cancelada.');
      else
        notify(
          `PDF exportado com ${source.length} ${noun}.${savedTo(saved)}`,
          'success',
        );
    } catch (e) {
      notify(describeError(e, 'Não foi possível exportar o PDF.'), 'error');
    } finally {
      finishOperation();
    }
  }

  return {
    toolDialog,
    setToolDialog,
    openTool,
    wholeDocument,
    setWholeDocument,
    onSelection,
    targetCount: target.length,
    compressionLevel,
    setCompressionLevel,
    splitEvery,
    setSplitEvery,
    rasterAccepted,
    setRasterAccepted,
    numberingEnabled,
    setNumberingEnabled,
    numberingFormat,
    setNumberingFormat,
    numberingStart,
    setNumberingStart,
    watermarkEnabled,
    setWatermarkEnabled,
    watermarkText,
    setWatermarkText,
    watermarkColor,
    setWatermarkColor,
    watermarkOpacity,
    setWatermarkOpacity,
    normalizeA4Enabled,
    setNormalizeA4Enabled,
    splitPdf,
    splitPdfEvery,
    splitByBlankSeparators,
    compressPdf,
    download,
    exportPages,
  };
}
