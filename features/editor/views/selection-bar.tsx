'use client';
import { Copy, Download, RotateCw, Trash2, X } from 'lucide-react';
import { formatPageSelection } from '@/lib/pdf/selection';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import { BusyButton } from './busy-button';

/** Page actions appear only when there's something selected. */
export function SelectionBar({ model }: { model: EditorViewModel }) {
  const {
    selected,
    selectedNumbers,
    busy,
    action,
    rotateSelected,
    duplicateSelected,
    download,
    remove,
    setSelected,
  } = model;
  if (!selected.size) return null;
  return (
    <div className="selection-bar" role="toolbar" aria-label="Ações das páginas selecionadas">
      <div className="selection-summary">
        <strong>
          {selected.size} {selected.size === 1 ? 'selecionada' : 'selecionadas'}
        </strong>
        <span>
          {selectedNumbers.length === 1 ? 'Página' : 'Páginas'} {formatPageSelection(selectedNumbers)}
        </span>
      </div>
      <button className="bar-btn" disabled={!!busy} onClick={rotateSelected}>
        <RotateCw size={17} aria-hidden="true" />
        Girar
      </button>
      <button className="bar-btn" disabled={!!busy} onClick={duplicateSelected}>
        <Copy size={17} aria-hidden="true" />
        Duplicar
      </button>
      <BusyButton
        className="bar-btn"
        disabled={!!busy}
        loading={action === 'export-selected'}
        loadingLabel="Extraindo…"
        onClick={() => void download(true)}
      >
        <Download size={17} aria-hidden="true" />
        Extrair seleção
      </BusyButton>
      <span className="bar-divider" aria-hidden="true" />
      <button className="bar-btn danger" disabled={!!busy} onClick={remove}>
        <Trash2 size={17} aria-hidden="true" />
        Excluir
      </button>
      <button
        className="bar-btn icon"
        aria-label="Limpar seleção (Esc)"
        title="Limpar seleção (Esc)"
        onClick={() => setSelected(new Set())}
      >
        <X size={17} aria-hidden="true" />
      </button>
    </div>
  );
}
