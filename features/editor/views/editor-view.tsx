'use client';
import { useEffect, useState } from 'react';
import { version } from '@/package.json';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import { AnalysisSettings } from './analysis-settings';
import { ExportDialog } from './export-dialog';
import { MergeOrderDialog } from './merge-order-dialog';
import { PagePreviewDialog } from './page-preview-dialog';
import { NoticeToasts } from './notice-toasts';
import { EmptyScreen } from './empty-screen';
import { Brand, HistoryButtons, ThemeButton, ToolsNav, WorkspaceHeader } from './workspace-bar';
import { FilesPanel } from './files-panel';
import { CheckBanner } from './check-banner';
import { PageGridSection } from './page-grid';
import { SelectionBar } from './selection-bar';
import { OcrDialog } from './ocr-dialog';
import { PageEditorScreen } from './page-editor/page-editor-screen';

function useTheme() {
  const [dark, setDark] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = localStorage.getItem('theme');
      if (saved) return saved === 'dark';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {}
  };
  return { dark, toggle };
}

export function EditorView({ model }: { model: EditorViewModel }) {
  const {
    pages,
    busy,
    operation,
    history,
    future,
    input,
    openFiles,
    addBlank,
    undo,
    redo,
    clearOpen,
    setClearOpen,
    clearDocument,
    previewBusy,
    notice,
    editor,
    setDragOver,
  } = model;
  const theme = useTheme();
  const [filesOpen, setFilesOpen] = useState(false);
  const importing = operation === 'import';

  return (
    <main className="app" data-version={version}>
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf,image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp,.bmp"
        multiple
        hidden
        onChange={(e) => openFiles(e.target.files)}
      />

      {!pages.length ? (
        <>
          <header className="app-header">
            <Brand />
            <div className="spacer" />
            {(history.length > 0 || future.length > 0) && (
              <div className="header-icons">
                <HistoryButtons
                  canUndo={!!history.length && !busy}
                  canRedo={!!future.length && !busy}
                  onUndo={undo}
                  onRedo={redo}
                />
              </div>
            )}
            <ThemeButton dark={theme.dark} onToggle={theme.toggle} />
          </header>
          <EmptyScreen
            busy={busy}
            importing={importing}
            onChoose={() => input.current?.click()}
            onFiles={openFiles}
            onBlank={addBlank}
          />
        </>
      ) : editor.open ? (
        <PageEditorScreen model={model} />
      ) : (
        <>
          <WorkspaceHeader model={model} dark={theme.dark} onToggleTheme={theme.toggle} />
          <ToolsNav model={model} filesOpen={filesOpen} onToggleFiles={() => setFilesOpen((v) => !v)} />
          <div className="workspace">
            {filesOpen && <FilesPanel model={model} />}
            <section
              className="document-area"
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('Files')) {
                  e.preventDefault();
                  setDragOver(true);
                }
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                if (e.dataTransfer.files.length) {
                  e.preventDefault();
                  setDragOver(false);
                  openFiles(e.dataTransfer.files);
                }
              }}
            >
              <CheckBanner model={model} />
              <PageGridSection model={model} />
            </section>
          </div>
          <SelectionBar model={model} />
        </>
      )}

      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent className="app-dialog">
          <DialogTitle>Limpar documento?</DialogTitle>
          <DialogDescription>
            Isso fecha o PDF e descarta as alterações e o histórico desta sessão. Exporte antes se
            quiser guardar suas edições. Os arquivos originais permanecem intactos.
          </DialogDescription>
          <div className="modal-actions">
            <button className="btn-outline btn-md" onClick={() => setClearOpen(false)}>
              Continuar editando
            </button>
            <button
              className="btn-primary btn-md"
              disabled={!!busy || previewBusy}
              onClick={clearDocument}
            >
              Limpar e começar outro
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <AnalysisSettings model={model} />
      <ExportDialog model={model} />
      <MergeOrderDialog model={model} />
      <PagePreviewDialog model={model} />
      <OcrDialog model={model} />
      <NoticeToasts notice={notice} />
    </main>
  );
}
