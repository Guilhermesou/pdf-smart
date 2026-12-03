'use client';
import { useState } from 'react';
import { ChevronDown, ChevronUp, EllipsisVertical, GripVertical, Plus } from 'lucide-react';
import type { EditorViewModel } from '../view-model/use-editor-view-model';
import { AppMenu, AppMenuItem, AppMenuSeparator } from './menu';

/** Source files in page order. Moving a file takes all of its pages along. */
export function FilesPanel({ model }: { model: EditorViewModel }) {
  const { files, busy, moveFile, selectFile, exportFile, removeFile } = model;
  const [dragging, setDragging] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  return (
    <aside className="files-panel" aria-label="Arquivos de origem">
      <div className="panel-intro">
        <h2>Arquivos de origem</h2>
        <p>A ordem aqui é a ordem das páginas. Mover um arquivo leva todas as páginas dele.</p>
      </div>
      <ol className="file-list">
        {files.map((file, i) => (
          // Dragging supplements the move buttons in each row.
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
          <li
            key={file.key}
            className="file-item"
            draggable={!busy}
            data-dragging={dragging === i || undefined}
            data-target={(target === i && dragging !== i) || undefined}
            onDragStart={(e) => {
              setDragging(i);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', file.key);
            }}
            onDragOver={(e) => {
              if (dragging === null) return;
              e.preventDefault();
              if (target !== i) setTarget(i);
            }}
            onDrop={(e) => {
              if (dragging === null) return;
              e.preventDefault();
              if (dragging !== i) moveFile(files[dragging].key, i);
              setDragging(null);
              setTarget(null);
            }}
            onDragEnd={() => {
              setDragging(null);
              setTarget(null);
            }}
          >
            <GripVertical size={16} className="file-grip" aria-hidden="true" />
            <span className="swatch swatch-lg" style={{ background: file.color }} />
            <div className="file-text">
              <strong title={file.name}>{file.name}</strong>
              <span>{file.range}</span>
            </div>
            <div className="file-moves">
              <button
                className="icon-btn mini"
                disabled={i === 0 || !!busy}
                aria-label={`Mover ${file.name} para cima`}
                onClick={() => moveFile(file.key, i - 1)}
              >
                <ChevronUp size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
              <button
                className="icon-btn mini"
                disabled={i === files.length - 1 || !!busy}
                aria-label={`Mover ${file.name} para baixo`}
                onClick={() => moveFile(file.key, i + 1)}
              >
                <ChevronDown size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
            <AppMenu
              label={`Opções de ${file.name}`}
              triggerClassName="icon-btn file-more"
              triggerProps={{
                'aria-label': `Opções de ${file.name}: selecionar páginas, exportar só este arquivo, remover`,
              }}
              align="end"
              width={240}
              trigger={<EllipsisVertical size={16} aria-hidden="true" />}
            >
              <AppMenuItem title="Selecionar as páginas" onClick={() => selectFile(file.key)} />
              <AppMenuItem
                title="Exportar só este arquivo"
                disabled={!!busy}
                onClick={() => exportFile(file.key)}
              />
              <AppMenuSeparator />
              <AppMenuItem
                title="Remover do documento"
                danger
                disabled={!!busy}
                onClick={() => removeFile(file.key)}
              />
            </AppMenu>
          </li>
        ))}
      </ol>
      <button
        className="add-files-btn"
        disabled={!!busy}
        onClick={() => model.input.current?.click()}
      >
        <Plus size={16} aria-hidden="true" />
        Adicionar arquivos
      </button>
    </aside>
  );
}
