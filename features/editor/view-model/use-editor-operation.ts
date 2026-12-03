'use client';
import { useRef, useState } from 'react';
export type EditorOperation =
  | 'import'
  | 'analysis'
  | 'check'
  | 'export'
  | 'compress';
/** The control that started the operation, so the view can show progress on it. */
export type EditorAction =
  | EditorOperation
  | 'split-selected'
  | 'split-rest'
  | 'split-every'
  | 'split-blank'
  | 'export-selected';

/** A synchronous gate prevents repeated clicks before React commits busy state. */
export function useEditorOperation() {
  const [operation, setOperation] = useState<EditorOperation | null>(null);
  const [action, setAction] = useState<EditorAction | null>(null);
  const [busy, setBusy] = useState('');
  const locked = useRef(false);
  const cancel = useRef(false);
  function beginOperation(
    kind: EditorOperation,
    message: string,
    source: EditorAction = kind,
  ) {
    if (locked.current) return false;
    locked.current = true;
    cancel.current = false;
    setOperation(kind);
    setAction(source);
    setBusy(message);
    return true;
  }
  function finishOperation() {
    locked.current = false;
    setOperation(null);
    setAction(null);
    setBusy('');
  }
  function requestCancel() {
    cancel.current = true;
  }
  function resetCancel() {
    cancel.current = false;
  }
  return {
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
  };
}
