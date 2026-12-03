/** Case- and accent-insensitive text search over the pages' native and OCR text. */

const MARKS = /[̀-ͯ]/g;

/** Lowercase, without diacritics, with runs of whitespace collapsed to one space. */
export function normalizeSearchText(text: string): string {
  return text.normalize('NFD').replace(MARKS, '').toLowerCase().replace(/\s+/g, ' ');
}

export type SearchablePage = { id: string; text: string; ocrText?: string };
export type SearchMatch = { id: string; count: number; snippet: string };

const SNIPPET_RADIUS = 40;

/**
 * Pages containing `query`, in list order, with how many times it occurs and a
 * short excerpt around the first occurrence. An empty query matches nothing.
 */
export function searchPages(
  pages: readonly SearchablePage[],
  query: string,
): SearchMatch[] {
  const needle = normalizeSearchText(query).trim();
  if (!needle) return [];
  const matches: SearchMatch[] = [];
  for (const page of pages) {
    // Normalization can change length (ligatures), so excerpts come from the
    // normalized text; it's lowercase but still readable.
    const haystack = normalizeSearchText(
      page.ocrText ? `${page.text}\n${page.ocrText}` : page.text,
    );
    let at = haystack.indexOf(needle);
    if (at < 0) continue;
    const first = at;
    let count = 0;
    while (at >= 0) {
      count++;
      at = haystack.indexOf(needle, at + needle.length);
    }
    const start = Math.max(0, first - SNIPPET_RADIUS);
    const end = Math.min(haystack.length, first + needle.length + SNIPPET_RADIUS);
    const snippet =
      (start > 0 ? '…' : '') +
      haystack.slice(start, end).trim() +
      (end < haystack.length ? '…' : '');
    matches.push({ id: page.id, count, snippet });
  }
  return matches;
}
