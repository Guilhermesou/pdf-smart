'use client';
import {
  ChevronDown,
  Download,
  Ellipsis,
  File as FileIcon,
  Layers,
  LoaderCircle,
  Moon,
  PenLine,
  Plus,
  Redo2,
  ScanText,
  Search,
  Settings2,
  Signature,
  Sun,
  Undo2,
  ZoomOut,
} from 'lucide-react';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import { BusyButton } from './busy-button';
import { AppMenu, AppMenuItem, AppMenuSeparator } from './menu';

const isMac =
  typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl+';

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <FileIcon size={18} aria-hidden="true" />
      </span>
      <span>
        pdf<span className="brand-light">smart</span>
      </span>
    </div>
  );
}

export function ThemeButton({ dark, onToggle }: { dark: boolean; onToggle: () => void }) {
  const label = dark ? 'Ativar modo claro' : 'Ativar modo escuro';
  return (
    <button className="icon-btn" aria-label={label} title={label} onClick={onToggle}>
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}

export function HistoryButtons({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  return (
    <>
      <button
        className="icon-btn"
        aria-label={`Desfazer (${MOD}Z)`}
        title={`Desfazer (${MOD}Z)`}
        disabled={!canUndo}
        onClick={onUndo}
      >
        <Undo2 size={18} aria-hidden="true" />
      </button>
      <button
        className="icon-btn"
        aria-label={`Refazer (⇧${MOD}Z)`}
        title={`Refazer (⇧${MOD}Z)`}
        disabled={!canRedo}
        onClick={onRedo}
      >
        <Redo2 size={18} aria-hidden="true" />
      </button>
    </>
  );
}

export function WorkspaceHeader({
  model,
  dark,
  onToggleTheme,
}: {
  model: EditorViewModel;
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const { pages, files, name, busy, operation, action, history, future, undo, redo } = model;
  const sourceCount = files.filter((f) => f.key !== 'new').length;
  const showBusy = !!busy && operation !== 'analysis' && operation !== 'check';
  return (
    <header className="app-header">
      <Brand />
      <span className="header-divider" aria-hidden="true" />
      <div className="doc-info">
        <strong>{name}.pdf</strong>
        <span>
          {pages.length} {pages.length === 1 ? 'página' : 'páginas'} · {sourceCount}{' '}
          {sourceCount === 1 ? 'arquivo de origem' : 'arquivos de origem'}
        </span>
      </div>
      {showBusy && (
        <span className="busy-pill" role="status" aria-live="polite">
          <LoaderCircle size={14} className="spin" aria-hidden="true" />
          {busy}
        </span>
      )}
      <div className="spacer" />
      <div className="header-icons">
        <HistoryButtons
          canUndo={!!history.length && !busy}
          canRedo={!!future.length && !busy}
          onUndo={undo}
          onRedo={redo}
        />
        <ThemeButton dark={dark} onToggle={onToggleTheme} />
      </div>
      <div className="split-btn">
        <BusyButton
          className="btn-primary split-main"
          disabled={!!busy || !pages.length}
          loading={action === 'export'}
          loadingLabel="Exportando…"
          onClick={() => void model.download(false)}
          title="Exportar o documento inteiro"
        >
          <Download size={18} aria-hidden="true" />
          Exportar PDF
        </BusyButton>
        <AppMenu
          label="Outras formas de exportar"
          triggerClassName="btn-primary split-toggle"
          triggerProps={{
            'aria-label': 'Outras formas de exportar: dividir em arquivos ou comprimir',
            title: 'Dividir em arquivos · Comprimir',
          }}
          disabled={!!busy || !pages.length}
          align="end"
          width={280}
          trigger={<ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />}
        >
          <AppMenuItem
            title="Dividir em arquivos"
            detail="Seleção e restante, partes iguais ou por folhas em branco"
            onClick={() => model.openTool('split')}
          />
          <AppMenuItem
            title="Comprimir"
            detail="Reduz o tamanho de PDFs digitalizados"
            onClick={() => model.openTool('compress')}
          />
        </AppMenu>
      </div>
    </header>
  );
}

export function ToolsNav({
  model,
  filesOpen,
  onToggleFiles,
}: {
  model: EditorViewModel;
  filesOpen: boolean;
  onToggleFiles: () => void;
}) {
  const {
    pages,
    files,
    busy,
    check,
    operation,
    recognition,
    editor,
    searchTerm,
    setSearchTerm,
    searchQuery,
    searchInPages,
    clearSearch,
  } = model;
  const job = recognition.job;
  const checking = operation === 'analysis' || operation === 'check';
  return (
    <nav className="tools-nav" aria-label="Ferramentas">
      <button
        className="tool-btn"
        aria-pressed={filesOpen}
        onClick={onToggleFiles}
      >
        <Layers size={17} aria-hidden="true" />
        Arquivos <span className="count-badge">{files.length}</span>
      </button>
      <AppMenu
        label="Adicionar ao documento"
        triggerClassName="outline-btn"
        disabled={!!busy}
        width={260}
        trigger={
          <>
            <Plus size={17} aria-hidden="true" />
            Adicionar
            <ChevronDown size={15} aria-hidden="true" />
          </>
        }
      >
        <AppMenuItem
          title="Arquivos PDF ou imagens…"
          detail="Entram no fim do documento"
          onClick={() => model.input.current?.click()}
        />
        <AppMenuItem
          title="Página em branco"
          detail="Tamanho A4, no fim do documento"
          onClick={model.addBlank}
        />
      </AppMenu>
      <span className="nav-divider" aria-hidden="true" />
      <button
        className="tool-btn"
        disabled={!pages.length || !!busy}
        onClick={() => editor.openEditor(editor.tool === 'sign' ? 'text' : undefined)}
      >
        <PenLine size={17} aria-hidden="true" />
        Editar página
      </button>
      <button
        className="tool-btn"
        disabled={!pages.length || !!busy}
        onClick={() => editor.openEditor('sign', model.pendingPages[0]?.id)}
      >
        <Signature size={17} aria-hidden="true" />
        Assinar
      </button>
      <button
        className="tool-btn"
        aria-pressed={!!job || recognition.open}
        disabled={!pages.length}
        onClick={recognition.openDialog}
      >
        <ScanText size={17} aria-hidden="true" />
        Reconhecer texto
        {job && (
          <span className="count-badge" aria-label={`Lendo ${job.index + 1} de ${job.total}`}>
            {job.index + 1}/{job.total}
          </span>
        )}
      </button>
      <AppMenu
        label="Verificar o documento"
        triggerClassName="tool-btn"
        triggerProps={{ 'aria-pressed': !!check || checking } as never}
        disabled={!pages.length || !!busy}
        width={300}
        trigger={
          <>
            {checking ? (
              <LoaderCircle size={17} className="spin" aria-hidden="true" />
            ) : (
              <ZoomOut size={17} aria-hidden="true" />
            )}
            Verificar
            <ChevronDown size={15} aria-hidden="true" />
          </>
        }
      >
        <AppMenuItem
          title="Páginas em branco"
          detail="Vazias, com carimbo EM BRANCO ou só numeração"
          onClick={() => void model.runBlankCheck()}
        />
        <AppMenuItem
          title="Assinaturas"
          detail="Campos já assinados e campos ainda vazios"
          onClick={() => void model.runSignatureCheck()}
        />
      </AppMenu>
      <div className="spacer" />
      <form
        className="search-field"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          searchInPages(searchTerm);
        }}
      >
        <Search size={16} aria-hidden="true" />
        <label className="sr-only" htmlFor="page-search">
          Buscar texto nas páginas
        </label>
        <input
          id="page-search"
          type="search"
          placeholder="Buscar texto nas páginas"
          value={searchTerm}
          disabled={!pages.length}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            if (!e.target.value) clearSearch();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && (searchQuery || searchTerm)) {
              e.preventDefault();
              e.stopPropagation();
              clearSearch();
            }
          }}
        />
        {!searchTerm && <kbd>{MOD}F</kbd>}
      </form>
      <button
        className="icon-btn"
        aria-label="Configurações"
        title="Configurações"
        onClick={() => model.setSettingsOpen(true)}
      >
        <Settings2 size={18} aria-hidden="true" />
      </button>
      <AppMenu
        label="Mais ações"
        triggerClassName="icon-btn"
        triggerProps={{
          'aria-label': 'Mais ações: inverter ordem, limpar documento',
          title: 'Mais ações',
        }}
        align="end"
        width={240}
        trigger={<Ellipsis size={18} aria-hidden="true" />}
      >
        <AppMenuItem
          title="Inverter ordem das páginas"
          disabled={pages.length < 2 || !!busy}
          onClick={model.reversePages}
        />
        <AppMenuItem
          title="Página em branco no fim"
          disabled={!!busy}
          onClick={model.addBlank}
        />
        <AppMenuSeparator />
        <AppMenuItem
          title="Limpar documento…"
          detail="Fecha o PDF e começa outro"
          danger
          disabled={!!busy || model.previewBusy}
          onClick={() => model.setClearOpen(true)}
        />
      </AppMenu>
    </nav>
  );
}
