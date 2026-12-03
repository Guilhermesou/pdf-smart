'use client';
import { useState } from 'react';
import { Check, ChevronDown, Search, ShieldCheck } from 'lucide-react';
import { VirtualPageGrid } from '@/components/virtual-page-grid';
import type { PageItem } from '@/lib/pdf/types';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import { AppPopover } from './menu';
import { PageThumb } from './page-thumb';
import { verdictLabel } from './labels';

function QuickSelection({ model }: { model: EditorViewModel }) {
  const {
    busy,
    pages,
    candidates,
    pendingPages,
    range,
    setRange,
    rangeError,
    setRangeError,
    applyRange,
    selectParity,
    invertSelection,
    selectSuggestions,
    setSelected,
  } = model;
  const [open, setOpen] = useState(false);
  const run = (action: () => void) => () => {
    action();
    setOpen(false);
  };
  return (
    <AppPopover
      label="Seleção rápida"
      triggerClassName="outline-btn plain"
      open={open}
      onOpenChange={setOpen}
      disabled={!!busy || !pages.length}
      width={300}
      trigger={
        <>
          Seleção rápida
          <ChevronDown size={16} aria-hidden="true" />
        </>
      }
    >
      <div className="quick-list">
        <button className="menu-item" onClick={run(() => selectParity('odd'))}>
          <strong className="menu-item-label">Páginas ímpares</strong>
        </button>
        <button className="menu-item" onClick={run(() => selectParity('even'))}>
          <strong className="menu-item-label">Páginas pares</strong>
        </button>
        <button className="menu-item" onClick={run(invertSelection)}>
          <strong className="menu-item-label">Inverter seleção</strong>
        </button>
        {candidates.length > 0 && (
          <button className="menu-item" onClick={run(selectSuggestions)}>
            <strong className="menu-item-label">Sugestões de páginas em branco ({candidates.length})</strong>
          </button>
        )}
        {pendingPages.length > 0 && (
          <button
            className="menu-item"
            onClick={run(() => setSelected(new Set(pendingPages.map((p) => p.id))))}
          >
            <strong className="menu-item-label">Falta assinar ({pendingPages.length})</strong>
          </button>
        )}
      </div>
      <div className="menu-separator" />
      <form
        className="range-form"
        onSubmit={(e) => {
          e.preventDefault();
          applyRange();
        }}
      >
        <label htmlFor="page-ranges">Por número</label>
        <div className="range-row">
          <input
            id="page-ranges"
            className="text-input"
            placeholder="Ex.: 1, 3, 5–10"
            value={range}
            onChange={(e) => {
              setRange(e.target.value);
              setRangeError('');
            }}
            aria-invalid={!!rangeError}
            aria-describedby="range-help"
          />
          <button className="btn-outline" type="submit">
            Selecionar
          </button>
        </div>
        <p id="range-help" className={rangeError ? 'field-error' : 'field-help'} role={rangeError ? 'alert' : undefined}>
          {rangeError || 'Números na ordem atual. Substitui a seleção.'}
        </p>
      </form>
    </AppPopover>
  );
}

function GridHeader({ model }: { model: EditorViewModel }) {
  const {
    pages,
    shown,
    selected,
    busy,
    view,
    setView,
    check,
    candidates,
    pendingPages,
    searchQuery,
    searchResults,
    selectVisible,
  } = model;
  const allSelected = shown.length > 0 && shown.every((p) => selected.has(p.id));
  const secondTab =
    check === 'blank'
      ? { view: 'suggestions' as const, label: 'Sugestões', count: candidates.length }
      : check === 'sig'
        ? { view: 'pending' as const, label: 'Falta assinar', count: pendingPages.length }
        : null;
  const hint =
    view === 'all'
      ? 'Arraste para reorganizar · Shift+clique seleciona um intervalo'
      : view === 'suggestions'
        ? 'Revise antes de excluir'
        : view === 'pending'
          ? 'Páginas com campo de assinatura vazio'
          : `Páginas com “${searchQuery}”`;
  return (
    <div className="grid-header">
      <button
        className="outline-btn plain select-all"
        aria-pressed={allSelected}
        disabled={!!busy || !shown.length}
        onClick={() => selectVisible(!allSelected)}
      >
        <span className="checkbox" data-on={allSelected || undefined}>
          <Check size={12} strokeWidth={3.5} aria-hidden="true" />
        </span>
        {view === 'all' ? 'Selecionar todas' : 'Selecionar visíveis'}
      </button>
      <QuickSelection model={model} />
      <span className="nav-divider flush" aria-hidden="true" />
      <div className="segmented" role="group" aria-label="Páginas exibidas">
        <button aria-pressed={view === 'all'} onClick={() => setView('all')}>
          Todas <span>{pages.length}</span>
        </button>
        {secondTab && (
          <button aria-pressed={view === secondTab.view} onClick={() => setView(secondTab.view)}>
            {secondTab.label} <span>{secondTab.count}</span>
          </button>
        )}
        {searchQuery && (
          <button aria-pressed={view === 'results'} onClick={() => setView('results')}>
            <Search size={13} aria-hidden="true" /> Resultados <span>{searchResults.length}</span>
          </button>
        )}
      </div>
      <div className="spacer" />
      <span className="grid-hint">{hint}</span>
    </div>
  );
}

function SearchStatus({ model }: { model: EditorViewModel }) {
  const { searchQuery, searchResults, view, setView, busy, selectSearchResults, clearSearch } = model;
  if (!searchQuery) return null;
  const total = searchResults.reduce((n, m) => n + m.count, 0);
  return (
    <div className="search-status" role="status">
      <Search size={15} aria-hidden="true" />
      <span>
        {searchResults.length
          ? `“${searchQuery}” em ${searchResults.length} ${searchResults.length === 1 ? 'página' : 'páginas'} · ${total} ${total === 1 ? 'ocorrência' : 'ocorrências'}`
          : `Nenhuma página contém “${searchQuery}”`}
      </span>
      {searchResults.length > 0 && view !== 'results' && (
        <button className="link-btn" onClick={() => setView('results')}>
          Ver resultados
        </button>
      )}
      {searchResults.length > 0 && (
        <button className="link-btn" disabled={!!busy} onClick={selectSearchResults}>
          Selecionar resultados
        </button>
      )}
      <button className="link-btn" onClick={clearSearch}>
        Limpar busca
      </button>
    </div>
  );
}

const BLANK_TONES: Record<string, string> = {
  blank: 'amber',
  stamp: 'blue',
  sparse: 'violet',
  bleed: 'gray',
};

function PageCard({ page, model }: { page: PageItem; model: EditorViewModel }) {
  const {
    pages,
    selected,
    busy,
    operation,
    view,
    check,
    pageIndices,
    searchMatches,
    statusOf,
    originOf,
    toggle,
    inspect,
    move,
    drop,
    startDrag,
    endDrag,
    dragging,
    renderThumbnail,
  } = model;
  const i = pageIndices.get(page.id)!;
  const on = selected.has(page.id);
  const match = searchMatches.get(page.id);
  const origin = originOf(page);
  const status = check === 'sig' ? statusOf(page) : undefined;
  const badge =
    check === 'blank' && page.verdict && page.verdict.kind !== 'content'
      ? { label: verdictLabel(page.verdict), tone: BLANK_TONES[page.verdict.kind], title: page.verdict.reason }
      : status === 'missing'
        ? { label: 'Falta assinar', tone: 'red', title: 'Campo de assinatura vazio' }
        : status === 'signed'
          ? { label: 'Assinada', tone: 'green', title: 'Há tinta sobre a linha de assinatura' }
          : null;
  return (
    // Dragging supplements the keyboard moves on the checkbox (Alt+setas).
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <article
      className="page-card"
      data-selected={on || undefined}
      data-hit={match ? true : undefined}
      draggable={!busy && view === 'all'}
      onMouseDown={(e) => {
        // Keep Shift+click from selecting the captions' text.
        if (e.shiftKey) e.preventDefault();
      }}
      onDragStart={(e) => {
        startDrag(page.id);
        e.dataTransfer.setData('text/plain', page.id);
      }}
      onDragOver={(e) => {
        if (dragging()) e.preventDefault();
      }}
      onDrop={(e) => {
        if (dragging()) {
          e.preventDefault();
          drop(page.id);
        }
      }}
      onDragEnd={endDrag}
    >
      <div className="card-thumb">
        <button
          className="thumb-open"
          aria-label={`Ampliar página ${i + 1}`}
          title="Clique para ampliar · Shift+clique ou ⌘/Ctrl+clique seleciona"
          disabled={operation === 'import'}
          onClick={(e) => {
            if (e.shiftKey || e.metaKey || e.ctrlKey) {
              if (!busy) toggle(page.id, e.shiftKey);
              return;
            }
            void inspect(page, i);
          }}
        >
          <PageThumb page={page} alt={`Miniatura da página ${i + 1}`} renderThumbnail={renderThumbnail} />
        </button>
        <button
          className="card-check"
          aria-pressed={on}
          aria-label={`Selecionar página ${i + 1}`}
          aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
          disabled={!!busy}
          onClick={(e) => toggle(page.id, e.shiftKey)}
          onKeyDown={(e) => {
            if (!e.altKey || busy) return;
            if (e.key === 'ArrowLeft' && i > 0) {
              e.preventDefault();
              move(page.id, -1);
            } else if (e.key === 'ArrowRight' && i < pages.length - 1) {
              e.preventDefault();
              move(page.id, 1);
            }
          }}
        >
          <Check size={14} strokeWidth={3.5} aria-hidden="true" />
        </button>
        {match && (
          <span className="match-pill" title={match.snippet}>
            <Search size={11} aria-hidden="true" />
            {match.count}
          </span>
        )}
        {badge && (
          <span className="verdict-pill" data-tone={badge.tone} title={badge.title}>
            {badge.label}
          </span>
        )}
      </div>
      <div className="card-caption">
        <strong>{String(i + 1).padStart(2, '0')}</strong>
        <span className="swatch" style={{ background: origin.color }} />
        <span className="origin" title={origin.label}>
          {origin.label}
        </span>
      </div>
    </article>
  );
}

export function PageGridSection({ model }: { model: EditorViewModel }) {
  const { shown, pages, view, setView, searchQuery, dragOver } = model;
  return (
    <div className="grid-section">
      <GridHeader model={model} />
      <SearchStatus model={model} />
      <VirtualPageGrid
        items={shown}
        className={dragOver ? 'drag-over' : ''}
        empty={
          <div className="no-results">
            {view === 'results' ? <Search size={28} /> : <Check size={28} />}
            <h3>{view === 'results' ? 'Nenhum resultado' : 'Nada para revisar aqui'}</h3>
            <p>
              {view === 'results'
                ? `Nenhuma página contém “${searchQuery}”.`
                : 'Não há páginas nesta visualização.'}
            </p>
            <button className="btn-outline" onClick={() => setView('all')}>
              Ver todas as páginas ({pages.length})
            </button>
          </div>
        }
        renderItem={(page) => <PageCard key={page.id} page={page} model={model} />}
      />
      <p className="privacy-note">
        <ShieldCheck size={15} aria-hidden="true" />
        Tudo é processado neste dispositivo. O arquivo original não é alterado.
      </p>
    </div>
  );
}
