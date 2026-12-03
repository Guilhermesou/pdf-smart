'use client';
import { useMemo, useState } from 'react';
import type { PageItem } from '@/lib/pdf/types';
import { formatPageSelection } from '@/lib/pdf/selection';
import { NEW_PAGES, groupBySource, sourceKey } from '../model/document';

/** Colours that tell source files apart in the grid and the files panel. */
export const FILE_COLORS = [
  '#306647',
  '#2f5f9e',
  '#9a5b00',
  '#7a3f9e',
  '#a33b3b',
  '#1f7676',
  '#5c6b1f',
  '#9e3f74',
];
const NEW_PAGES_COLOR = '#9aa3ae';

export type SourceFile = {
  key: string;
  name: string;
  color: string;
  pages: PageItem[];
  /** "Páginas 1–6 · 6 páginas" */
  range: string;
};

export function useSourceFiles(pages: PageItem[]) {
  const [meta, setMeta] = useState<Map<string, { name: string; color: string }>>(
    () => new Map(),
  );

  const register = (source: string, name: string) =>
    setMeta((current) => {
      if (current.has(source)) return current;
      const color = FILE_COLORS[current.size % FILE_COLORS.length];
      return new Map(current).set(source, { name, color });
    });

  const infoOf = (key: string) =>
    key === NEW_PAGES
      ? { name: 'Páginas novas', color: NEW_PAGES_COLOR }
      : (meta.get(key) ?? { name: 'Arquivo', color: NEW_PAGES_COLOR });

  const files: SourceFile[] = useMemo(
    () =>
      groupBySource(pages).map((group) => {
        const info =
          group.key === NEW_PAGES
            ? { name: 'Páginas novas', color: NEW_PAGES_COLOR }
            : (meta.get(group.key) ?? { name: 'Arquivo', color: NEW_PAGES_COLOR });
        const count = group.pages.length;
        const label = count === 1 ? 'Página' : 'Páginas';
        return {
          key: group.key,
          ...info,
          pages: group.pages,
          range: `${label} ${formatPageSelection(group.positions)} · ${count} ${count === 1 ? 'página' : 'páginas'}`,
        };
      }),
    [pages, meta],
  );

  /** "contrato.pdf · p. 6" for a page card. */
  const originOf = (page: PageItem) => {
    const info = infoOf(sourceKey(page));
    return {
      color: info.color,
      label: page.source ? `${info.name} · p. ${page.index + 1}` : 'Página nova',
    };
  };

  const reset = () => setMeta(new Map());

  return { files, register, originOf, infoOf, reset };
}
