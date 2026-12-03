import type { Verdict } from '@/lib/pdf/detection';

export const labels = {
  blank: 'Em branco',
  stamp: 'Carimbo EM BRANCO',
  sparse: 'Poucos detalhes',
  bleed: 'Possível verso',
  content: 'Com conteúdo',
};

/** Badge text; "sparse" covers both pages with only a page number and faint marks. */
export const verdictLabel = (verdict: Verdict) =>
  verdict.kind === 'sparse' && /numera/i.test(verdict.reason)
    ? 'Só numeração'
    : labels[verdict.kind];
