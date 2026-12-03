'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileStack,
  Settings2,
  Combine,
  Scissors,
  Minimize2,
  Upload,
  ShieldCheck,
  ScanLine,
  Plus,
  Download,
  Trash2,
  RotateCw,
  Undo2,
  Redo2,
  Copy,
  ArrowLeft,
  ArrowRight,
  Eye,
  GripVertical,
  Check,
  FilePlus2,
  X,
  Sun,
  Moon,
  Search,
} from 'lucide-react';
import { version } from '@/package.json';
import { VirtualPageGrid } from '@/components/virtual-page-grid';

import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { formatPageSelection } from '@/lib/pdf/selection';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { labels } from './labels';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import { AnalysisProgressPanel } from './analysis-progress-panel';
import { AnalysisSettings } from './analysis-settings';
import { ExportDialog } from './export-dialog';
import { MergeOrderDialog } from './merge-order-dialog';
import { PagePreviewDialog } from './page-preview-dialog';
import { BusyButton } from './busy-button';
import { NoticeToasts } from './notice-toasts';
import type { PageItem } from '@/lib/pdf/types';

function PageCardThumbnail({
  page,
  pageIndex,
  renderThumbnail,
  onThumbnailLoaded,
}: {
  page: PageItem;
  pageIndex: number;
  renderThumbnail: (
    page: PageItem,
  ) => Promise<{ thumb: string; ink: number; interiorInk?: number }>;
  onThumbnailLoaded: (
    id: string,
    thumb: string,
    ink: number,
    interiorInk?: number,
  ) => void;
}) {
  const [thumb, setThumb] = useState(page.thumb);
  const currentThumb = page.thumb || thumb;
  const isLoading = !currentThumb && !!page.source;

  useEffect(() => {
    if (currentThumb || !page.source) return;

    let active = true;

    void renderThumbnail(page)
      .then((res) => {
        if (!active) return;
        setThumb(res.thumb);
        onThumbnailLoaded(page.id, res.thumb, res.ink, res.interiorInk);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [currentThumb, page, renderThumbnail, onThumbnailLoaded]);

  if (currentThumb) {
    return (
      <img
        src={currentThumb}
        alt={`Miniatura da página ${pageIndex + 1}`}
        loading="lazy"
        style={{
          transform: `rotate(${page.rotation}deg)`,
          maxWidth: page.rotation % 180 ? '70%' : undefined,
        }}
      />
    );
  }

  return (
    <span className={`blank-paper ${isLoading ? 'loading-thumb' : ''}`}>
      {isLoading && <span className="thumb-spinner" />}
    </span>
  );
}

export function EditorView({ model }: { model: EditorViewModel }) {
  const {
    rotateSelected,
    duplicateSelected,
    reversePages,
    invertSelection,
    selectSuggestions,
    selectVisible,
    pages,
    selected,
    setSelected,
    history,
    future,
    operation,
    action,
    busy,
    notice,
    setSettingsOpen,
    clearOpen,
    setClearOpen,
    openTool,
    range,
    setRange,
    rangeError,
    setRangeError,
    filter,
    view,
    setView,
    searchTerm,
    setSearchTerm,
    searchQuery,
    searchResults,
    searchMatches,
    searchInPages,
    clearSearch,
    selectSearchResults,
    dragOver,
    setDragOver,
    name,
    previewBusy,
    inspect,
    input,
    drag,
    pageIndices,
    candidates,
    shown,
    analyzedCount,
    selectedNumbers,
    selectParity,
    applyRange,
    undo,
    redo,
    toggle,
    openFiles,
    addBlank,
    clearDocument,
    remove,
    move,
    drop,
    runAnalysis,
    download,
    renderThumbnail,
  } = model;
  const importing = operation === 'import';
  const analyzing = operation === 'analysis';
  /** Whether Shift was held for the checkbox click being handled. */
  const extendSelection = useRef(false);

  const onThumbnailLoaded = useCallback(
    (id: string, thumb: string, ink: number, interiorInk?: number) => {
      const page = pages.find((p) => p.id === id);
      if (page) {
        page.thumb = thumb;
        page.ink = ink;
        if (interiorInk !== undefined) page.interiorInk = interiorInk;
      }
    },
    [pages],
  );

  const [isDark, setIsDark] = useState(() => {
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
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {}
  };

  return (
    <main>
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon">
            <FileStack size={23} />
          </span>
          pdf<span className="brand-light">smart</span>
          <span className="app-version" aria-label={`Versão ${version}`}>
            v{version}
          </span>
        </div>
        <div className="header-actions">
          <button
            className="theme-toggle"
            aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            title={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            onClick={toggleTheme}
          >
            {isDark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <span className="privacy">
            <ShieldCheck size={16} /> Seus arquivos ficam com você
          </span>
        </div>
      </header>
      {pages.length > 0 && (
        <div className="workspace-heading">
          <h1>Organizar páginas</h1>
          <div className="heading-actions">
            {busy && !analyzing && (
              <span className="busy-detail" role="status" aria-live="polite">
                {busy}
              </span>
            )}
            {selected.size > 0 && (
              <BusyButton
                className="secondary"
                disabled={!!busy}
                loading={action === 'export'}
                loadingLabel="Exportando…"
                onClick={() => void download(false)}
                title="Exportar o documento inteiro"
              >
                Exportar tudo{' '}
                <span className="button-count">{pages.length}</span>
              </BusyButton>
            )}
            <BusyButton
              className="primary"
              disabled={!!busy}
              loading={
                action === (selected.size ? 'export-selected' : 'export')
              }
              loadingLabel="Exportando…"
              onClick={() => void download(selected.size > 0)}
              title={
                selected.size
                  ? 'Exportar só as páginas selecionadas, na ordem atual'
                  : 'Exportar o documento inteiro'
              }
            >
              <Download size={17} />{' '}
              {selected.size ? 'Exportar selecionadas' : 'Exportar PDF'}{' '}
              <span className="button-count">
                {selected.size || pages.length}
              </span>
            </BusyButton>
          </div>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf,image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp,.bmp"
        multiple
        hidden
        onChange={(e) => openFiles(e.target.files)}
      />
      <div className="workspace-tools" aria-label="Ferramentas de PDF">
        <span className="tool-current">
          <FileStack size={18} /> Organizar
        </span>
        <BusyButton
          disabled={!!busy}
          loading={importing}
          loadingLabel="Abrindo…"
          onClick={() => input.current?.click()}
        >
          <Combine size={18} /> Juntar PDFs
        </BusyButton>
        <button
          disabled={!pages.length || !!busy}
          onClick={() => openTool('split')}
        >
          <Scissors size={18} /> Dividir
          {selected.size > 0 && (
            <span className="button-count">{selected.size}</span>
          )}
        </button>
        <button
          disabled={!pages.length || !!busy}
          onClick={() => openTool('compress')}
        >
          <Minimize2 size={18} /> Comprimir
          {selected.size > 0 && (
            <span className="button-count">{selected.size}</span>
          )}
        </button>
        <div className="tool-spacer" />
        <button
          disabled={
            (!pages.length && !history.length && !future.length) ||
            !!busy ||
            previewBusy
          }
          onClick={() => setClearOpen(true)}
        >
          <X size={18} /> Limpar documento
        </button>
        <BusyButton
          disabled={!pages.length || !!busy}
          loading={analyzing}
          loadingLabel="Analisando…"
          onClick={runAnalysis}
        >
          <ScanLine size={18} /> Detectar folhas em branco
        </BusyButton>
        <button onClick={() => setSettingsOpen(true)}>
          <Settings2 size={18} /> Configurações
        </button>
      </div>
      <AnalysisProgressPanel model={model} />
      <div className="editor-layout">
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
          {!pages.length ? (
            <div className={`empty-editor ${dragOver ? 'drag-over' : ''}`}>
              <div className="upload-symbol">
                <FileStack size={38} />
              </div>
              {(history.length > 0 || future.length > 0) && (
                <div className="review-controls">
                  <button
                    className="secondary"
                    disabled={!!busy || !history.length}
                    onClick={undo}
                    aria-label="Desfazer última alteração"
                  >
                    <Undo2 size={17} /> Desfazer
                  </button>
                  <button
                    className="secondary"
                    disabled={!!busy || !future.length}
                    onClick={redo}
                    aria-label="Refazer última alteração"
                  >
                    <Redo2 size={17} /> Refazer
                  </button>
                </div>
              )}
              <h2>Seu próximo PDF começa aqui</h2>
              <p>
                Arraste PDFs ou imagens (PNG, JPG, WEBP) para organizar e
                juntar.
              </p>
              <BusyButton
                className="primary"
                disabled={!!busy}
                loading={importing}
                loadingLabel="Abrindo arquivos…"
                onClick={() => input.current?.click()}
              >
                <Upload size={17} /> Abrir arquivos PDF ou imagens
              </BusyButton>
              <small role="status" aria-live="polite">
                {busy || 'Processamento local · Sem cadastro · Sem enviar seus PDFs'}
              </small>
              <button
                className="text-button blank-start"
                disabled={!!busy}
                onClick={addBlank}
              >
                ou comece com uma página vazia
              </button>
            </div>
          ) : (
            <>
              <div className="document-bar">
                <div className="document-name">
                  <FileStack size={18} />
                  <span>
                    {name}.pdf
                    <small>
                      {pages.length} páginas ·{' '}
                      {new Set(pages.map((p) => p.source).filter(Boolean)).size}{' '}
                      arquivos de origem
                    </small>
                  </span>
                </div>
                <BusyButton
                  className="secondary"
                  disabled={!!busy}
                  loading={importing}
                  loadingLabel="Abrindo…"
                  onClick={() => input.current?.click()}
                >
                  <Plus size={16} /> Adicionar PDF
                </BusyButton>
              </div>
              <div className="toolbar">
                <label className="check-label">
                  <Checkbox
                    disabled={!!busy || !shown.length}
                    checked={
                      !!shown.length && shown.every((p) => selected.has(p.id))
                    }
                    onCheckedChange={(value) => selectVisible(!!value)}
                  />
                  <span>
                    {selected.size
                      ? `${selected.size} selecionadas`
                      : filter
                        ? 'Selecionar sugestões visíveis'
                        : view === 'results'
                          ? 'Selecionar resultados visíveis'
                          : 'Selecionar todas'}
                  </span>
                  <span className="selection-hint">
                    Shift+clique seleciona um intervalo
                  </span>
                </label>
                <div className="tool-actions">
                  <button
                    title="Girar páginas selecionadas"
                    aria-label="Girar páginas selecionadas"
                    disabled={!selected.size || !!busy}
                    onClick={rotateSelected}
                  >
                    <RotateCw size={17} />
                  </button>
                  <button
                    title="Excluir páginas selecionadas"
                    aria-label="Excluir páginas selecionadas"
                    disabled={!selected.size || !!busy}
                    onClick={remove}
                  >
                    <Trash2 size={17} />
                    <span>
                      Excluir{selected.size ? ` (${selected.size})` : ''}
                    </span>
                  </button>
                  <span className="separator" />
                  <button
                    title="Desfazer última alteração"
                    aria-label="Desfazer última alteração"
                    disabled={!history.length || !!busy}
                    onClick={undo}
                  >
                    <Undo2 size={17} />
                  </button>
                  <button
                    title="Refazer última alteração"
                    aria-label="Refazer última alteração"
                    disabled={!future.length || !!busy}
                    onClick={redo}
                  >
                    <Redo2 size={17} />
                  </button>
                  <button
                    title="Duplicar páginas selecionadas"
                    disabled={!selected.size || !!busy}
                    onClick={duplicateSelected}
                  >
                    <Copy size={17} /> Duplicar
                  </button>
                  <button
                    disabled={pages.length < 2 || !!busy}
                    onClick={reversePages}
                  >
                    Inverter ordem
                  </button>
                  <button
                    className="with-text"
                    disabled={!!busy}
                    onClick={addBlank}
                  >
                    <FilePlus2 size={17} />
                    <span>Página vazia</span>
                  </button>
                </div>
              </div>
              <div className="selection-panel compact-selection">
                <div className="selection-row">
                  <div className="quick-selection">
                    <span>Seleção rápida</span>
                    <button
                      disabled={!!busy || !pages.length}
                      onClick={invertSelection}
                    >
                      Inverter seleção
                    </button>
                    <button
                      className="secondary"
                      disabled={!!busy}
                      onClick={() => selectParity('odd')}
                    >
                      Ímpares
                    </button>
                    <button
                      className="secondary"
                      disabled={!!busy}
                      onClick={() => selectParity('even')}
                    >
                      Pares
                    </button>
                    <button
                      className="secondary"
                      disabled={!!busy || !candidates.length}
                      onClick={selectSuggestions}
                    >
                      Sugestões ({candidates.length})
                    </button>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      applyRange();
                    }}
                  >
                    <label className="sr-only" htmlFor="page-ranges">
                      Selecionar por número
                    </label>
                    <div className="range-controls">
                      <Input
                        id="page-ranges"
                        placeholder="Ex.: 1, 3, 5–10"
                        value={range}
                        disabled={!!busy}
                        onChange={(e) => {
                          setRange(e.target.value);
                          setRangeError('');
                        }}
                        aria-invalid={!!rangeError}
                        aria-describedby="selection-help"
                      />
                      <button
                        className="secondary"
                        disabled={!!busy}
                        type="submit"
                      >
                        Selecionar
                      </button>
                    </div>
                  </form>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      searchInPages(searchTerm);
                    }}
                  >
                    <label className="sr-only" htmlFor="page-search">
                      Buscar texto no documento
                    </label>
                    <div className="range-controls">
                      <Input
                        id="page-search"
                        type="search"
                        placeholder="Buscar no texto… (⌘F)"
                        value={searchTerm}
                        disabled={!!busy || !pages.length}
                        onChange={(e) => {
                          setSearchTerm(e.target.value);
                          if (!e.target.value) clearSearch();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && searchQuery) {
                            e.preventDefault();
                            e.stopPropagation();
                            clearSearch();
                          }
                        }}
                      />
                      <button
                        className="secondary"
                        disabled={!!busy || !pages.length || !searchTerm.trim()}
                        type="submit"
                        title="Listar as páginas com este texto"
                      >
                        <Search size={15} /> Buscar
                      </button>
                    </div>
                  </form>
                </div>
                <p id="selection-help" className="sr-only">
                  Use os números na ordem atual. A seleção informada substitui a
                  anterior.
                </p>
                {rangeError && (
                  <p role="alert" className="range-error">
                    {rangeError}
                  </p>
                )}
                {searchQuery && (
                  <div className="search-readout" role="status">
                    <Search size={15} />
                    <span>
                      {searchResults.length
                        ? `“${searchQuery}” em ${searchResults.length} ${searchResults.length === 1 ? 'página' : 'páginas'} · ${searchResults.reduce((n, m) => n + m.count, 0)} ocorrências`
                        : `Nenhuma página contém “${searchQuery}”`}
                    </span>
                    {searchResults.length > 0 && view !== 'results' && (
                      <button
                        className="text-button"
                        onClick={() => setView('results')}
                      >
                        Ver resultados
                      </button>
                    )}
                    {searchResults.length > 0 && (
                      <button
                        className="text-button"
                        disabled={!!busy}
                        onClick={selectSearchResults}
                      >
                        Selecionar resultados
                      </button>
                    )}
                    <button className="text-button" onClick={clearSearch}>
                      Limpar busca
                    </button>
                  </div>
                )}
                {!!selected.size && (
                  <div className="selection-readout">
                    <details>
                      <summary>
                        {selected.size} de {pages.length} selecionadas · ver
                        números
                      </summary>
                      <p>{formatPageSelection(selectedNumbers)}</p>
                    </details>
                    <button
                      className="text-button"
                      disabled={!!busy}
                      onClick={() => setSelected(new Set())}
                    >
                      Limpar seleção
                    </button>
                  </div>
                )}
              </div>
              <div className="analysis-overview" role="status">
                <ScanLine size={22} />
                <div>
                  <strong>
                    {analyzedCount
                      ? `${candidates.length} sugestões · ${analyzedCount}/${pages.length} páginas analisadas`
                      : 'Páginas ainda não analisadas'}
                  </strong>
                  <p>
                    {!analyzedCount
                      ? 'Clique em Analisar páginas para procurar páginas vazias e carimbos.'
                      : !candidates.length
                        ? 'Nenhuma sugestão encontrada. Experimente incluir pequenos detalhes e confira os motivos ao ampliar uma página.'
                        : 'As sugestões estão marcadas nas miniaturas. Revise antes de excluir.'}
                  </p>
                </div>
                <BusyButton
                  className="secondary"
                  disabled={!!busy}
                  loading={analyzing}
                  loadingLabel="Analisando…"
                  onClick={runAnalysis}
                >
                  {analyzedCount ? 'Analisar novamente' : 'Analisar páginas'}
                </BusyButton>
              </div>
              <div className="grid-caption">
                <div
                  className="page-views"
                  role="group"
                  aria-label="Páginas exibidas"
                >
                  <button
                    aria-pressed={view === 'all'}
                    onClick={() => setView('all')}
                  >
                    Todas ({pages.length})
                  </button>
                  <button
                    aria-pressed={view === 'suggestions'}
                    onClick={() => setView('suggestions')}
                  >
                    Sugestões ({candidates.length})
                  </button>
                  {searchQuery && (
                    <button
                      aria-pressed={view === 'results'}
                      onClick={() => setView('results')}
                    >
                      <Search size={13} /> Resultados ({searchResults.length})
                    </button>
                  )}
                </div>
                <span>
                  {view === 'suggestions'
                    ? 'Revise antes de excluir'
                    : view === 'results'
                      ? `Páginas com “${searchQuery}”`
                      : 'Arraste para reorganizar · Shift+clique para intervalos'}
                </span>
              </div>
              <VirtualPageGrid
                items={shown}
                className={dragOver ? 'drag-over' : ''}
                empty={
                  <div className="no-results">
                    {view === 'results' ? (
                      <Search size={28} />
                    ) : (
                      <Check size={28} />
                    )}
                    <h3>
                      {view === 'results'
                        ? 'Nenhum resultado'
                        : 'Nenhuma página suspeita'}
                    </h3>
                    <p>
                      {view === 'results'
                        ? `Nenhuma página contém “${searchQuery}”.`
                        : 'Não há sugestões nesta visualização.'}
                    </p>
                    <button
                      className="secondary"
                      onClick={() => setView('all')}
                    >
                      Ver páginas restantes ({pages.length})
                    </button>
                  </div>
                }
                renderItem={(p) => {
                  const i = pageIndices.get(p.id)!;
                  const match = searchMatches.get(p.id);
                  return (
                    // Dragging supplements the accessible move buttons below.
                    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
                    <article
                      key={p.id}
                      className={`page-card ${selected.has(p.id) ? 'selected' : ''} ${match ? 'search-hit' : ''}`}
                      draggable={!busy && view === 'all'}
                      onMouseDown={(e) => {
                        // Keep Shift+click from selecting the page labels' text.
                        if (e.shiftKey) e.preventDefault();
                      }}
                      onDragStart={(e) => {
                        drag.current = p.id;
                        e.dataTransfer.setData('text/plain', p.id);
                      }}
                      onDragOver={(e) => {
                        if (drag.current) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        if (drag.current) {
                          e.preventDefault();
                          drop(p.id);
                        }
                      }}
                      onDragEnd={() => {
                        drag.current = null;
                      }}
                    >
                      <div
                        className="page-top"
                        onClickCapture={(e) => {
                          extendSelection.current = e.shiftKey;
                        }}
                        onKeyDownCapture={(e) => {
                          extendSelection.current = e.shiftKey;
                        }}
                      >
                        <Checkbox
                          disabled={!!busy}
                          aria-label={`Selecionar página ${i + 1}`}
                          checked={selected.has(p.id)}
                          onCheckedChange={() => {
                            toggle(p.id, extendSelection.current);
                            extendSelection.current = false;
                          }}
                        />
                        <GripVertical size={15} />
                      </div>
                      <button
                        className="page-image"
                        aria-label={`Ampliar página ${i + 1}`}
                        title="Clique para ampliar · Shift+clique ou ⌘/Ctrl+clique para selecionar"
                        disabled={operation === 'import'}
                        onClick={(e) => {
                          if (e.shiftKey || e.metaKey || e.ctrlKey) {
                            if (!busy) toggle(p.id, e.shiftKey);
                            return;
                          }
                          void inspect(p, i);
                        }}
                      >
                        <PageCardThumbnail
                          page={p}
                          pageIndex={i}
                          renderThumbnail={renderThumbnail}
                          onThumbnailLoaded={onThumbnailLoaded}
                        />
                        <span className="zoom-hint">
                          <Eye size={18} /> Ampliar
                        </span>
                      </button>
                      <div className="page-bottom">
                        <strong>{String(i + 1).padStart(2, '0')}</strong>
                        <span>
                          {p.source ? `Original ${p.index + 1}` : 'Nova página'}
                        </span>
                        <div className="move-controls">
                          <button
                            disabled={i === 0 || !!busy}
                            aria-label={`Mover página ${i + 1} para antes`}
                            onClick={() => move(p.id, -1)}
                          >
                            <ArrowLeft size={13} />
                          </button>
                          <button
                            disabled={i === pages.length - 1 || !!busy}
                            aria-label={`Mover página ${i + 1} para depois`}
                            onClick={() => move(p.id, 1)}
                          >
                            <ArrowRight size={13} />
                          </button>
                        </div>
                      </div>
                      {match && (
                        <div className="search-match" title={match.snippet}>
                          <Search size={11} />
                          {match.count}{' '}
                          {match.count === 1 ? 'ocorrência' : 'ocorrências'}
                        </div>
                      )}
                      {p.verdict && (
                        <div
                          title={p.verdict.reason}
                          className={`verdict ${p.verdict.kind}`}
                        >
                          <span className="dot" />
                          {labels[p.verdict.kind]}
                        </div>
                      )}
                    </article>
                  );
                }}
              />
              <div className="document-foot">
                <ShieldCheck size={14} /> O original permanece intacto. As
                mudanças são aplicadas na exportação.
              </div>
            </>
          )}
        </section>
        <Dialog open={clearOpen} onOpenChange={setClearOpen}>
          <DialogContent>
            <div>
              <DialogTitle>Limpar documento?</DialogTitle>
              <DialogDescription>
                Isso fecha o PDF e descarta as alterações e o histórico desta
                sessão. Exporte antes se quiser guardar suas edições. Os
                arquivos originais permanecem intactos.
              </DialogDescription>
            </div>
            <button className="secondary" onClick={() => setClearOpen(false)}>
              Continuar editando
            </button>
            <button
              className="primary"
              disabled={!!busy || previewBusy}
              onClick={clearDocument}
            >
              Limpar e começar outro
            </button>
          </DialogContent>
        </Dialog>
        <AnalysisSettings model={model} />
      </div>
      <ExportDialog model={model} />
      <MergeOrderDialog model={model} />
      <footer>
        FEITO PARA DOCUMENTOS REAIS.<span>Organizar. Revisar. Resolver.</span>
      </footer>
      <PagePreviewDialog model={model} />
      <NoticeToasts notice={notice} />
    </main>
  );
}
