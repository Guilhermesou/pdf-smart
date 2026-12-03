'use client';
import { useMemo, useRef, useState } from 'react';
import {
  paritySelection,
  parsePageSelection,
  formatPageSelection,
  rangeBetween,
} from '@/lib/pdf/selection';
import { searchPages, type SearchMatch } from '@/lib/pdf/search';
import type { PageItem } from '@/lib/pdf/types';
import type { Notify } from './notice';

/**
 * Which pages the grid lists: all of them, blank-page suggestions, search results
 * or pages whose signature fields are still empty.
 */
export type PageView = 'all' | 'suggestions' | 'results' | 'pending';

export type PageSelectionProps = {
  pages: PageItem[];
  selected: Set<string>;
  setSelected: React.Dispatch<React.SetStateAction<Set<string>>>;
  candidates: PageItem[];
  /** Pages with empty signature fields. */
  pending: PageItem[];
  /** Pages with any text recognized later added, for search. */
  searchable: PageItem[];
  notify: Notify;
};

export function usePageSelection({
  pages,
  selected,
  setSelected,
  candidates,
  pending,
  searchable,
  notify,
}: PageSelectionProps) {
  const [range, setRange] = useState('');
  const [rangeError, setRangeError] = useState('');
  const [view, setView] = useState<PageView>('all');
  const [searchTerm, setSearchTerm] = useState('');
  /** The submitted query; results follow page edits while it stays set. */
  const [searchQuery, setSearchQuery] = useState('');
  /** Last page clicked without Shift: one end of a Shift+click range. */
  const anchor = useRef<string | null>(null);

  const searchResults = useMemo(
    () => searchPages(searchable, searchQuery),
    [searchable, searchQuery],
  );
  const searchMatches = useMemo(
    () => new Map<string, SearchMatch>(searchResults.map((m) => [m.id, m])),
    [searchResults],
  );

  const shown =
    view === 'suggestions'
      ? candidates
      : view === 'pending'
        ? pending
        : view === 'results'
          ? pages.filter((page) => searchMatches.has(page.id))
          : pages;

  const filter = view === 'suggestions';
  const setFilter = (on: boolean) => setView(on ? 'suggestions' : 'all');

  /**
   * Plain click toggles one page. Shift+click gives every page between the last
   * clicked one and this one the state this page is switching to, in the order
   * shown on screen.
   */
  const toggle = (id: string, extend = false) => {
    const from = anchor.current;
    anchor.current = id;
    setSelected((current) => {
      const next = new Set(current);
      const select = !current.has(id);
      const ids = extend
        ? rangeBetween(
            shown.map((page) => page.id),
            from,
            id,
          )
        : [id];
      for (const pageId of ids) {
        if (select) next.add(pageId);
        else next.delete(pageId);
      }
      return next;
    });
  };

  const selectParity = (parity: 'odd' | 'even') => {
    const nums = paritySelection(pages.length, parity);
    setSelected(new Set(nums.map((n) => pages[n - 1].id)));
    setRangeError('');
    notify(
      `${nums.length} páginas ${parity === 'odd' ? 'ímpares' : 'pares'} selecionadas na ordem atual.`,
    );
  };

  const applyRange = () => {
    try {
      const positions = parsePageSelection(range, pages.length);
      setSelected(new Set(positions.map((n) => pages[n - 1].id)));
      setRangeError('');
      notify(
        `${positions.length} páginas selecionadas: ${formatPageSelection(positions)}.`,
      );
    } catch (e) {
      setRangeError(e instanceof Error ? e.message : 'Seleção inválida.');
    }
  };

  const invertSelection = () =>
    setSelected(
      new Set(
        pages.filter((page) => !selected.has(page.id)).map((page) => page.id),
      ),
    );

  const selectSuggestions = () => {
    setSelected(new Set(candidates.map((page) => page.id)));
    setView('suggestions');
  };

  const selectVisible = (checked: boolean) =>
    setSelected(checked ? new Set(shown.map((page) => page.id)) : new Set());

  /** Lists the pages containing the term; the selection is left as it is. */
  const searchInPages = (term: string) => {
    const query = term.trim();
    setSearchTerm(term);
    if (!query) {
      clearSearch();
      return;
    }
    setSearchQuery(query);
    const found = searchPages(searchable, query);
    if (found.length) {
      const total = found.reduce((sum, m) => sum + m.count, 0);
      setView('results');
      notify(
        `“${query}” aparece ${total} ${total === 1 ? 'vez' : 'vezes'} em ${found.length} ${found.length === 1 ? 'página' : 'páginas'}.`,
      );
    } else {
      setView((current) => (current === 'results' ? 'all' : current));
      notify(
        `Nenhuma página contém “${query}”. Páginas digitalizadas só têm texto depois de Reconhecer texto.`,
      );
    }
  };

  const clearSearch = () => {
    setSearchTerm('');
    setSearchQuery('');
    setView((current) => (current === 'results' ? 'all' : current));
  };

  const selectSearchResults = () => {
    setSelected(new Set(searchResults.map((m) => m.id)));
    notify(`${searchResults.length} páginas com “${searchQuery}” selecionadas.`);
  };

  return {
    range,
    setRange,
    rangeError,
    setRangeError,
    view,
    setView,
    filter,
    setFilter,
    shown,
    toggle,
    searchTerm,
    setSearchTerm,
    searchQuery,
    searchResults,
    searchMatches,
    searchInPages,
    clearSearch,
    selectSearchResults,
    applyRange,
    selectParity,
    invertSelection,
    selectSuggestions,
    selectVisible,
  };
}
