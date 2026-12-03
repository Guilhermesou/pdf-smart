'use client';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  Combine,
  FileText,
  GripVertical,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { isImageFile } from '@/lib/pdf/image-import';
import type { EditorViewModel } from '../view-model/use-editor-view-model';

type Props = {
  model: Pick<
    EditorViewModel,
    | 'mergeQueue'
    | 'moveMergeFile'
    | 'removeMergeFile'
    | 'sortMergeQueueByName'
    | 'cancelMerge'
    | 'confirmMerge'
    | 'pages'
  >;
};

const size = (bytes: number) =>
  bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Lets the user set the order of several files before they are merged. */
export function MergeOrderDialog({ model }: Props) {
  const {
    mergeQueue,
    moveMergeFile,
    removeMergeFile,
    sortMergeQueueByName,
    cancelMerge,
    confirmMerge,
    pages,
  } = model;
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const queue = mergeQueue ?? [];

  return (
    <Dialog
      open={mergeQueue !== null}
      onOpenChange={(open) => {
        if (!open) cancelMerge();
      }}
    >
      <DialogContent className="tool-dialog merge-dialog">
        <DialogTitle>Ordem da junção</DialogTitle>
        <DialogDescription>
          Arraste os arquivos ou use as setas para definir a ordem. O primeiro
          da lista vem primeiro no PDF final
          {pages.length > 0 ? ', depois das páginas já abertas' : ''}.
        </DialogDescription>
        <ol className="merge-list" aria-label="Arquivos a juntar, em ordem">
          {queue.map((item, index) => (
            // Drag is a mouse shortcut; the arrow buttons give the same control by keyboard.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
            <li
              key={item.id}
              className={`merge-item${dragging === index ? ' dragging' : ''}${
                over === index && dragging !== index ? ' drop-target' : ''
              }`}
              draggable
              onDragStart={(e) => {
                setDragging(index);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', item.id);
              }}
              onDragOver={(e) => {
                if (dragging === null) return;
                e.preventDefault();
                e.stopPropagation();
                setOver(index);
              }}
              onDrop={(e) => {
                if (dragging === null) return;
                e.preventDefault();
                e.stopPropagation();
                moveMergeFile(dragging, index);
                setDragging(null);
                setOver(null);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
            >
              <GripVertical size={16} className="merge-grip" aria-hidden />
              <span className="merge-position">{index + 1}</span>
              {isImageFile(item.file) ? (
                <ImageIcon size={16} aria-hidden />
              ) : (
                <FileText size={16} aria-hidden />
              )}
              <span className="merge-name" title={item.name}>
                {item.name}
              </span>
              <small>{size(item.file.size)}</small>
              <button
                type="button"
                className="merge-action"
                disabled={index === 0}
                onClick={() => moveMergeFile(index, index - 1)}
                aria-label={`Subir ${item.name}`}
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                className="merge-action"
                disabled={index === queue.length - 1}
                onClick={() => moveMergeFile(index, index + 1)}
                aria-label={`Descer ${item.name}`}
              >
                <ArrowDown size={15} />
              </button>
              <button
                type="button"
                className="merge-action"
                onClick={() => removeMergeFile(item.id)}
                aria-label={`Remover ${item.name} da junção`}
              >
                <X size={15} />
              </button>
            </li>
          ))}
        </ol>
        <div className="merge-footer">
          <button
            type="button"
            className="text-button"
            disabled={queue.length < 2}
            onClick={sortMergeQueueByName}
          >
            <ArrowDownAZ size={15} /> Ordenar por nome
          </button>
          <div className="merge-buttons">
            <button type="button" className="secondary" onClick={cancelMerge}>
              Cancelar
            </button>
            <button
              type="button"
              className="primary"
              disabled={!queue.length}
              onClick={confirmMerge}
            >
              <Combine size={16} /> Juntar {queue.length}{' '}
              {queue.length === 1 ? 'arquivo' : 'arquivos'}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
