import type { PageItem } from '../../../lib/pdf/types';
import type { Mark } from '../../../lib/pdf/markup';

export const HISTORY_LIMIT = 20;
export type DocumentState = {
  pages: PageItem[];
  selected: Set<string>;
  history: PageItem[][];
  future: PageItem[][];
};
export const createDocumentState = (): DocumentState => ({
  pages: [],
  selected: new Set(),
  history: [],
  future: [],
});
type Change<T> = T | ((previous: T) => T);
export type DocumentAction =
  | { type: 'replace'; pages: Change<PageItem[]> }
  | { type: 'select'; selected: Change<Set<string>> }
  | { type: 'commit'; pages: PageItem[]; previous?: PageItem[] }
  | { type: 'undo' | 'redo' | 'clear' };
const appendHistory = (history: PageItem[][], pages: PageItem[]) => [
  ...history.slice(-(HISTORY_LIMIT - 1)),
  pages,
];

/** Pure, atomic document transitions. Temporary import/analysis updates aren't edits. */
export function documentReducer(
  state: DocumentState,
  action: DocumentAction,
): DocumentState {
  switch (action.type) {
    case 'replace':
      return {
        ...state,
        pages:
          typeof action.pages === 'function'
            ? action.pages(state.pages)
            : action.pages,
      };
    case 'select':
      return {
        ...state,
        selected:
          typeof action.selected === 'function'
            ? action.selected(state.selected)
            : action.selected,
      };
    case 'commit': {
      if (action.pages === state.pages && !action.previous) return state;
      const ids = new Set(action.pages.map((page) => page.id));
      return {
        pages: action.pages,
        selected: new Set([...state.selected].filter((id) => ids.has(id))),
        history: appendHistory(state.history, action.previous ?? state.pages),
        future: [],
      };
    }
    case 'undo':
      if (!state.history.length) return state;
      return {
        pages: state.history.at(-1)!,
        selected: new Set(),
        history: state.history.slice(0, -1),
        future: appendHistory(state.future, state.pages),
      };
    case 'redo':
      if (!state.future.length) return state;
      return {
        pages: state.future.at(-1)!,
        selected: new Set(),
        history: appendHistory(state.history, state.pages),
        future: state.future.slice(0, -1),
      };
    case 'clear':
      return createDocumentState();
  }
}

export function movePage(
  pages: PageItem[],
  id: string,
  destination: number,
): PageItem[] {
  const from = pages.findIndex((page) => page.id === id);
  if (
    from < 0 ||
    destination < 0 ||
    destination >= pages.length ||
    from === destination
  )
    return pages;
  const next = [...pages];
  const [page] = next.splice(from, 1);
  next.splice(destination, 0, page);
  return next;
}
/** Moves one item to a new position; out-of-range moves leave the list as is. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (
    from < 0 ||
    from >= items.length ||
    to < 0 ||
    to >= items.length ||
    from === to
  )
    return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
export function rotatePages(pages: PageItem[], selected: Set<string>) {
  return pages.map((page) =>
    selected.has(page.id)
      ? { ...page, rotation: (page.rotation + 90) % 360 }
      : page,
  );
}
export function duplicatePages(
  pages: PageItem[],
  selected: Set<string>,
  createId: () => string,
) {
  return pages.flatMap((page) =>
    selected.has(page.id) ? [page, { ...page, id: createId() }] : [page],
  );
}

const fileNameOrder = new Intl.Collator('pt-BR', {
  numeric: true,
  sensitivity: 'base',
});
/**
 * File pickers and drag-and-drop hand files over in no guaranteed order
 * (macOS WebView follows click order or the dragged item). Merging follows
 * the file names instead, with natural numbering: "2" before "10".
 */
export function orderFilesForMerge<T extends { name: string }>(
  files: Iterable<T>,
): T[] {
  return Array.from(files).sort((a, b) =>
    fileNameOrder.compare(a.name, b.name),
  );
}

/** Pages added in the editor have no file; they're listed together as one group. */
export const NEW_PAGES = 'new';
export const sourceKey = (page: PageItem) => page.source ?? NEW_PAGES;
/** OCR and signature results describe a source page, whatever copy shows it. */
export const contentKey = (page: PageItem) =>
  page.source ? `${page.source}:${page.index}` : `blank:${page.id}`;

export type SourceGroup = {
  key: string;
  pages: PageItem[];
  /** 1-based positions in the document. */
  positions: number[];
};

/** Files in the order their first page appears. */
export function groupBySource(pages: PageItem[]): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  pages.forEach((page, i) => {
    const key = sourceKey(page);
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, pages: [], positions: [] }));
    group.pages.push(page);
    group.positions.push(i + 1);
  });
  return [...groups.values()];
}

/**
 * Moves a whole file to another place in the file order. Every page of the file
 * goes with it, gathered together if they were spread out.
 */
export function moveSource(pages: PageItem[], key: string, to: number): PageItem[] {
  const groups = groupBySource(pages);
  const from = groups.findIndex((group) => group.key === key);
  const reordered = moveItem(groups, from, to);
  if (reordered === groups) return pages;
  return reordered.flatMap((group) => group.pages);
}

export function updateMarkup(
  pages: PageItem[],
  pageId: string,
  frame: { width: number; height: number },
  change: (items: Mark[]) => Mark[],
): PageItem[] {
  return pages.map((page) => {
    if (page.id !== pageId) return page;
    const markup = page.markup ?? { ...frame, items: [] };
    const items = change(markup.items);
    return {
      ...page,
      markup: items.length ? { ...markup, items } : undefined,
    };
  });
}
