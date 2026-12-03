'use client';
import { useCallback, useEffect, useRef, useState, useMemo, useLayoutEffect } from 'react';
import { usePagePreview } from '@/hooks/use-page-preview';
import { useDocumentBridge } from './use-document-bridge';
import { useDocumentModel } from './use-document-model';
import { useEditorOperation } from './use-editor-operation';
import { useDocumentAnalysis } from './use-document-analysis';
import { usePageSelection } from './use-page-selection';
import { useDocumentExport } from './use-document-export';
import { useEditorKeyboard } from './use-editor-keyboard';
import { useSourceFiles } from './use-source-files';
import { useTextRecognition } from './use-text-recognition';
import { useDocumentCheck } from './use-document-check';
import { usePageEditor } from './use-page-editor';
import {
  movePage,
  rotatePages,
  duplicatePages,
  orderFilesForMerge,
  moveItem,
  moveSource,
  sourceKey,
  contentKey,
} from '../model/document';
import { paintBeforeWork, describeError } from '@/lib/pdf/runtime';
import type { Notice, NoticeTone } from './notice';
import { isImageFile, convertImageToPdf } from '@/lib/pdf/image-import';
import type { EditorServices } from '../model/editor-services';
import type { PageItem } from '@/lib/pdf/types';

export type MergeItem = { id: string; name: string; file: File };

export function useEditorViewModel(services: EditorServices) {
  const {
    importPdf,
    renderThumbnail,
    analyze,
    exportPdf,
    exportPdfParts,
    compressPages,
    saveBytes,
    releaseUnusedResources,
  } = services;

  const documentModel = useDocumentModel();
  const { pages, selected, history, future, setPages, setSelected } =
    documentModel;
  /** Latest pages, for work that finishes after a render. */
  const latestPages = useRef(pages);
  useLayoutEffect(() => {
    latestPages.current = pages;
  });
  const sourceFiles = useSourceFiles(pages);

  const {
    operation,
    action,
    busy,
    setBusy,
    locked,
    cancel,
    beginOperation,
    finishOperation,
    requestCancel,
    resetCancel,
  } = useEditorOperation();

  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeId = useRef(0);
  const notify = useCallback(
    (text: string, tone: NoticeTone = 'info') =>
      setNotice({ id: ++noticeId.current, text, tone }),
    [],
  );
  const [clearOpen, setClearOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [name, setName] = useState('documento');
  /** Files waiting for the user to confirm their merge order. */
  const [mergeQueue, setMergeQueue] = useState<MergeItem[] | null>(null);

  const {
    previewPageId,
    preview,
    previewInfo,
    previewTitle,
    previewBusy,
    inspect,
    closePreview,
  } = usePagePreview(
    (text) => notify(text, 'error'),
    services.renderPage,
    services.signal,
  );

  const input = useRef<HTMLInputElement>(null);
  const drag = useRef<string | null>(null);

  useEffect(() => {
    if (!operation) releaseUnusedResources(pages, [...history, ...future]);
  }, [pages, history, future, operation, releaseUnusedResources]);

  const pageIndices = useMemo(
    () => new Map(pages.map((p, i) => [p.id, i])),
    [pages],
  );

  const candidates = pages.filter(
    (p) => p.verdict && p.verdict.kind !== 'content',
  );

  const check = useDocumentCheck({
    pages,
    services,
    locked,
    cancel,
    beginOperation,
    finishOperation,
    notify,
  });

  const recognition = useTextRecognition({
    pages,
    selected,
    services,
    rotatePages: (rotations) => {
      if (locked.current) {
        notify('Algumas páginas parecem tortas; gire-as quando a operação atual terminar.');
        return;
      }
      documentModel.commit(
        latestPages.current.map((page) =>
          rotations.has(page.id)
            ? { ...page, rotation: rotations.get(page.id)! }
            : page,
        ),
      );
    },
    notify,
  });

  /** Pages carrying text recognized later, for search. */
  const searchable = useMemo(
    () =>
      pages.map((page) => {
        const found = recognition.recognized.get(contentKey(page));
        return found
          ? { ...page, ocrText: `${page.ocrText ?? ''}\n${found.text}` }
          : page;
      }),
    [pages, recognition.recognized],
  );
  /** Recognized words go into the exported PDF as invisible text. */
  const withTextLayers = (list: PageItem[]) =>
    list.map((page) => {
      const found = recognition.recognized.get(contentKey(page));
      return found ? { ...page, textLayer: found.layer } : page;
    });

  const analysis = useDocumentAnalysis({
    pages,
    setPages,
    analyze,
    locked,
    cancel,
    beginOperation,
    finishOperation,
    setBusy,
    notify,
  });

  const { setAnalysisProgress } = analysis;

  const selection = usePageSelection({
    pages,
    selected,
    setSelected,
    candidates,
    pending: check.pending,
    searchable,
    notify,
  });

  const { filter, setFilter, setRange, setRangeError, shown, toggle } =
    selection;

  const exportActions = useDocumentExport({
    pages,
    selected,
    name,
    exportPdf: (list, ...rest) => exportPdf(withTextLayers(list), ...rest),
    exportPdfParts: (list, ...rest) =>
      exportPdfParts(withTextLayers(list), ...rest),
    compressPages,
    saveBytes,
    locked,
    cancel,
    beginOperation,
    finishOperation,
    setBusy,
    notify,
    setAnalysisProgress,
  });

  const { setToolDialog, setRasterAccepted, setWholeDocument } = exportActions;

  const analyzedCount = pages.filter((p) => p.verdict).length;
  const selectedNumbers = pages.flatMap((p, i) =>
    selected.has(p.id) ? [i + 1] : [],
  );

  const update = (next: PageItem[], previous?: PageItem[]) => {
    if (locked.current) return;
    setAnalysisProgress(null);
    documentModel.commit(next, previous);
  };

  function undo() {
    if (locked.current) return;
    documentModel.undo();
    setAnalysisProgress(null);
    setFilter(false);
  }

  function redo() {
    if (locked.current) return;
    documentModel.redo();
    setAnalysisProgress(null);
    setFilter(false);
  }

  /** Several files go through the merge-order list first; one file opens at once. */
  function openFiles(files: FileList | File[] | null) {
    if (!files?.length || locked.current) return;
    const list = Array.from(files);
    if (input.current) input.current.value = '';
    if (list.length === 1) {
      void importFiles(list);
      return;
    }
    setMergeQueue(
      orderFilesForMerge(
        list.map((file) => ({
          id: crypto.randomUUID(),
          name: file.name,
          file,
        })),
      ),
    );
  }

  const moveMergeFile = (from: number, to: number) =>
    setMergeQueue((queue) => queue && moveItem(queue, from, to));
  const removeMergeFile = (id: string) =>
    setMergeQueue((queue) => queue && queue.filter((item) => item.id !== id));
  const sortMergeQueueByName = () =>
    setMergeQueue((queue) => queue && orderFilesForMerge(queue));
  const cancelMerge = () => setMergeQueue(null);
  function confirmMerge() {
    if (!mergeQueue?.length) return;
    const ordered = mergeQueue.map((item) => item.file);
    setMergeQueue(null);
    void importFiles(ordered);
  }

  async function importFiles(ordered: File[]) {
    if (!ordered.length || locked.current) return;
    if (!beginOperation('import', 'Abrindo documentos…')) return;
    setAnalysisProgress(null);
    const added: PageItem[] = [];
    setFilter(false);
    const errors: string[] = [];
    try {
      await paintBeforeWork();
      for (const rawFile of ordered) {
        let file = rawFile;
        if (isImageFile(file)) {
          try {
            setBusy(`Convertendo ${file.name}…`);
            file = await convertImageToPdf(file);
          } catch {
            errors.push(`${file.name}: falha ao converter imagem para PDF.`);
            continue;
          }
        } else if (!file.name.toLowerCase().endsWith('.pdf')) {
          errors.push(`${file.name}: selecione um PDF ou imagem.`);
          continue;
        }
        try {
          added.push(
            ...(await importPdf(file, setBusy, (partial) => {
              if (partial[0]?.source)
                sourceFiles.register(partial[0].source, rawFile.name);
              setPages([...pages, ...added, ...partial]);
            })),
          );
          const last = added.at(-1);
          if (last?.source) sourceFiles.register(last.source, rawFile.name);
        } catch (e) {
          errors.push(describeError(e, `Não foi possível abrir ${file.name}.`));
        }
      }
      setPages([...pages, ...added]);
      if (added.length) {
        if (!pages.length) setName(ordered[0].name.replace(/\.[^.]+$/i, ''));
        documentModel.commit([...pages, ...added], pages);
        setFilter(false);
      }
      if (errors.length) notify(errors.join(' '), 'error');
      if (added.length)
        notify(`${added.length} páginas adicionadas.`, 'success');
    } finally {
      finishOperation();
      if (input.current) input.current.value = '';
    }
  }

  function addBlank() {
    update([
      ...pages,
      {
        id: crypto.randomUUID(),
        source: null,
        index: 0,
        rotation: 0,
        thumb: '',
        text: '',
        ink: 0,
      },
    ]);
    setFilter(false);
  }

  function clearDocument() {
    if (locked.current || previewBusy) return;
    closePreview();
    documentModel.clear();
    setFilter(false);
    setRange('');
    setRangeError('');
    selection.clearSearch();
    setAnalysisProgress(null);
    setName('documento');
    setDragOver(false);
    setToolDialog(null);
    setRasterAccepted(false);
    setWholeDocument(false);
    setClearOpen(false);
    editor.closeEditor();
    check.reset();
    recognition.reset();
    sourceFiles.reset();
    resetCancel();
    drag.current = null;
    if (input.current) input.current.value = '';
    notify('Documento limpo. Abra outro PDF para continuar.');
  }

  function remove() {
    const remaining = pages.filter((p) => !selected.has(p.id));
    update(remaining);
    if (
      filter &&
      !remaining.some((p) => p.verdict && p.verdict.kind !== 'content')
    )
      setFilter(false);
    notify(`${selected.size} páginas removidas. Você pode desfazer.`);
    setSelected(new Set());
  }

  function move(id: string, offset: number) {
    update(
      movePage(pages, id, pages.findIndex((page) => page.id === id) + offset),
    );
  }

  function drop(id: string) {
    if (drag.current)
      update(
        movePage(
          pages,
          drag.current,
          pages.findIndex((page) => page.id === id),
        ),
      );
    drag.current = null;
  }
  /** Page drag-and-drop in the grid: the page being dragged, if any. */
  const startDrag = (id: string) => {
    drag.current = id;
  };
  const endDrag = () => {
    drag.current = null;
  };
  const dragging = () => drag.current !== null;

  const rotateSelected = () => update(rotatePages(pages, selected));

  /** Moves a whole source file up or down in the file order. */
  const moveFile = (key: string, to: number) => update(moveSource(pages, key, to));
  const selectFile = (key: string) =>
    setSelected(new Set(pages.filter((p) => sourceKey(p) === key).map((p) => p.id)));
  function removeFile(key: string) {
    const remaining = pages.filter((p) => sourceKey(p) !== key);
    const count = pages.length - remaining.length;
    update(remaining);
    notify(`${count} páginas removidas. Você pode desfazer.`);
  }
  const exportFile = (key: string) => {
    const file = sourceFiles.files.find((f) => f.key === key);
    if (!file) return;
    const base = file.name.replace(/\.[^.]+$/, '');
    void exportActions.exportPages(file.pages, base, 'export', `páginas de ${file.name}`);
  };

  /** Runs the blank-page check, then lists its suggestions. */
  async function runBlankCheck() {
    if (locked.current || !pages.length) return;
    check.setCheck('blank');
    await analysis.runAnalysis();
    const found = latestPages.current.some(
      (p) => p.verdict && p.verdict.kind !== 'content',
    );
    selection.setView(found ? 'suggestions' : 'all');
  }
  async function runSignatureCheck() {
    await check.runSignatureCheck();
    selection.setView('all');
  }
  function closeCheck() {
    check.setCheck(null);
    setAnalysisProgress(null);
    if (selection.view === 'suggestions' || selection.view === 'pending')
      selection.setView('all');
  }

  const editor = usePageEditor({
    pages,
    selected,
    commit: (next) => update(next),
    services,
    fieldsOf: check.fieldsOf,
    markSigned: check.markSigned,
    notify,
  });
  const duplicateSelected = () =>
    update(duplicatePages(pages, selected, () => crypto.randomUUID()));
  const reversePages = () => update([...pages].reverse());

  const reviewPages = shown;
  const reviewIndex = reviewPages.findIndex((p) => p.id === previewPageId);

  function navigatePreview(offset: number) {
    const page = reviewPages[reviewIndex + offset];
    if (page) void inspect(page, pageIndices.get(page.id)!);
  }

  function reviewPage(exclude: boolean) {
    if (!previewPageId || locked.current) return;
    setSelected((current) => {
      const next = new Set(current);
      if (exclude) next.add(previewPageId);
      else next.delete(previewPageId);
      return next;
    });
    if (reviewIndex < reviewPages.length - 1) navigatePreview(1);
    else {
      closePreview();
      notify(
        'Revisão concluída. Confira a seleção e use Excluir para remover as páginas marcadas.',
      );
    }
  }

  useDocumentBridge(pages, busy);

  useEditorKeyboard({
    busy,
    selectedSize: selected.size,
    shownSize: shown.length,
    undo,
    redo,
    remove,
    rotateSelected,
    selectVisible: selection.selectVisible,
    clearSelection: () => setSelected(new Set()),
    previewOpen: preview !== null,
    closePreview,
    editorOpen: editor.open,
  });

  return {
    rotateSelected,
    duplicateSelected,
    reversePages,
    invertSelection: selection.invertSelection,
    selectSuggestions: selection.selectSuggestions,
    selectVisible: selection.selectVisible,
    pages,
    selected,
    setSelected,
    history,
    future,
    operation,
    action,
    busy,
    analysisProgress: analysis.analysisProgress,
    setAnalysisProgress: analysis.setAnalysisProgress,
    notice,
    notify,
    ocr: analysis.ocr,
    setOcr: analysis.setOcr,
    sensitive: analysis.sensitive,
    setSensitive: analysis.setSensitive,
    ignoreBorders: analysis.ignoreBorders,
    setIgnoreBorders: analysis.setIgnoreBorders,
    scanMode: analysis.scanMode,
    setScanMode: analysis.setScanMode,
    bypassCache: analysis.bypassCache,
    setBypassCache: analysis.setBypassCache,
    settingsOpen: analysis.settingsOpen,
    setSettingsOpen: analysis.setSettingsOpen,
    clearOpen,
    setClearOpen,
    toolDialog: exportActions.toolDialog,
    setToolDialog: exportActions.setToolDialog,
    openTool: exportActions.openTool,
    wholeDocument: exportActions.wholeDocument,
    setWholeDocument: exportActions.setWholeDocument,
    onSelection: exportActions.onSelection,
    targetCount: exportActions.targetCount,
    compressionLevel: exportActions.compressionLevel,
    setCompressionLevel: exportActions.setCompressionLevel,
    splitEvery: exportActions.splitEvery,
    setSplitEvery: exportActions.setSplitEvery,
    rasterAccepted: exportActions.rasterAccepted,
    setRasterAccepted: exportActions.setRasterAccepted,
    numberingEnabled: exportActions.numberingEnabled,
    setNumberingEnabled: exportActions.setNumberingEnabled,
    numberingFormat: exportActions.numberingFormat,
    setNumberingFormat: exportActions.setNumberingFormat,
    numberingStart: exportActions.numberingStart,
    setNumberingStart: exportActions.setNumberingStart,
    watermarkEnabled: exportActions.watermarkEnabled,
    setWatermarkEnabled: exportActions.setWatermarkEnabled,
    watermarkText: exportActions.watermarkText,
    setWatermarkText: exportActions.setWatermarkText,
    watermarkColor: exportActions.watermarkColor,
    setWatermarkColor: exportActions.setWatermarkColor,
    watermarkOpacity: exportActions.watermarkOpacity,
    setWatermarkOpacity: exportActions.setWatermarkOpacity,
    normalizeA4Enabled: exportActions.normalizeA4Enabled,
    setNormalizeA4Enabled: exportActions.setNormalizeA4Enabled,
    range: selection.range,
    setRange: selection.setRange,
    rangeError: selection.rangeError,
    setRangeError: selection.setRangeError,
    filter: selection.filter,
    setFilter: selection.setFilter,
    view: selection.view,
    setView: selection.setView,
    searchTerm: selection.searchTerm,
    setSearchTerm: selection.setSearchTerm,
    searchQuery: selection.searchQuery,
    searchResults: selection.searchResults,
    searchMatches: selection.searchMatches,
    searchInPages: selection.searchInPages,
    clearSearch: selection.clearSearch,
    selectSearchResults: selection.selectSearchResults,
    dragOver,
    setDragOver,
    name,
    previewPageId,
    preview,
    previewInfo,
    previewTitle,
    previewBusy,
    inspect,
    closePreview,
    input,
    startDrag,
    endDrag,
    dragging,
    requestCancel,
    pageIndices,
    candidates,
    shown,
    analyzedCount,
    selectedNumbers,
    selectParity: selection.selectParity,
    splitPdf: exportActions.splitPdf,
    splitPdfEvery: exportActions.splitPdfEvery,
    splitByBlankSeparators: exportActions.splitByBlankSeparators,
    compressPdf: exportActions.compressPdf,
    applyRange: selection.applyRange,
    undo,
    redo,
    toggle,
    openFiles,
    mergeQueue,
    moveMergeFile,
    removeMergeFile,
    sortMergeQueueByName,
    cancelMerge,
    confirmMerge,
    addBlank,
    clearDocument,
    remove,
    move,
    drop,
    runAnalysis: analysis.runAnalysis,
    download: exportActions.download,
    reviewPages,
    reviewIndex,
    navigatePreview,
    reviewPage,
    renderThumbnail,
    renderPage: services.renderPage,
    files: sourceFiles.files,
    originOf: sourceFiles.originOf,
    moveFile,
    selectFile,
    removeFile,
    exportFile,
    check: check.check,
    checkProgress: check.progress,
    statusOf: check.statusOf,
    pendingPages: check.pending,
    signedPages: check.signed,
    emptyFields: check.emptyFields,
    runBlankCheck,
    runSignatureCheck,
    closeCheck,
    recognition,
    editor,
  };
}

export type EditorViewModel = ReturnType<typeof useEditorViewModel>;
