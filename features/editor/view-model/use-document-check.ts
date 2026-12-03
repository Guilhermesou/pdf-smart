'use client';
import { useState } from 'react';
import { describeError, paintBeforeWork } from '@/lib/pdf/runtime';
import type { PageItem } from '@/lib/pdf/types';
import type { SignatureField } from '@/lib/pdf/signatures';
import type { EditorServices } from '../model/editor-services';
import { contentKey } from '../model/document';
import type { Notify } from './notice';
import type { EditorOperation } from './use-editor-operation';

/** Which check the banner, the verdict badges and the second tab are about. */
export type DocumentCheck = 'blank' | 'sig';
export type SignatureStatus = 'missing' | 'signed';
export type CheckProgress = { index: number; total: number; pageNumber: number };

type Props = {
  pages: PageItem[];
  services: Pick<EditorServices, 'checkSignatures'>;
  locked: React.RefObject<boolean>;
  cancel: React.RefObject<boolean>;
  beginOperation: (kind: EditorOperation, message: string) => boolean;
  finishOperation: () => void;
  notify: Notify;
};

export function useDocumentCheck({
  pages,
  services,
  locked,
  cancel,
  beginOperation,
  finishOperation,
  notify,
}: Props) {
  const [check, setCheck] = useState<DocumentCheck | null>(null);
  const [fields, setFields] = useState<Map<string, SignatureField[]>>(
    () => new Map(),
  );
  const [progress, setProgress] = useState<CheckProgress | null>(null);

  const fieldsOf = (page: PageItem) => fields.get(contentKey(page));
  const statusOf = (page: PageItem): SignatureStatus | undefined => {
    const found = fieldsOf(page);
    if (!found?.length) return undefined;
    return found.some((field) => !field.signed) ? 'missing' : 'signed';
  };
  const pending = pages.filter((page) => statusOf(page) === 'missing');
  const signed = pages.filter((page) => statusOf(page) === 'signed');
  const emptyFields = pages.reduce(
    (sum, page) => sum + (fieldsOf(page)?.filter((f) => !f.signed).length ?? 0),
    0,
  );

  async function runSignatureCheck() {
    if (locked.current || !pages.length) return;
    if (!beginOperation('check', 'Verificando assinaturas…')) return;
    setCheck('sig');
    const list = pages;
    const found = new Map(fields);
    setProgress({ index: 0, total: list.length, pageNumber: 1 });
    try {
      await paintBeforeWork();
      await services.checkSignatures(
        list,
        (index, total) => setProgress({ index, total, pageNumber: index + 1 }),
        cancel,
        ({ page, fields: pageFields }) => {
          found.set(contentKey(page), pageFields);
          setFields(new Map(found));
        },
      );
      const missing = list.filter((page) =>
        found.get(contentKey(page))?.some((field) => !field.signed),
      ).length;
      if (cancel.current) notify('Verificação interrompida. Os resultados obtidos foram mantidos.');
      else if (
        !list.some((page) => found.get(contentKey(page))?.length)
      )
        notify('Nenhum campo de assinatura encontrado. A verificação procura linhas com um nome ou cargo embaixo.');
      else
        notify(
          missing
            ? `${missing} ${missing === 1 ? 'página tem' : 'páginas têm'} campo de assinatura vazio.`
            : 'Todos os campos de assinatura encontrados estão assinados.',
          missing ? 'info' : 'success',
        );
    } catch (error) {
      notify(describeError(error, 'Não foi possível verificar as assinaturas.'), 'error');
    } finally {
      setProgress(null);
      finishOperation();
    }
  }

  /** After a signature is placed on fields, they count as signed. */
  const markSigned = (page: PageItem, indices: number[]) =>
    setFields((current) => {
      const key = contentKey(page);
      const list = current.get(key);
      if (!list) return current;
      return new Map(current).set(
        key,
        list.map((field, i) => (indices.includes(i) ? { ...field, signed: true } : field)),
      );
    });

  const reset = () => {
    setCheck(null);
    setFields(new Map());
    setProgress(null);
  };

  return {
    check,
    setCheck,
    fieldsOf,
    statusOf,
    pending,
    signed,
    emptyFields,
    progress,
    runSignatureCheck,
    markSigned,
    reset,
  };
}
