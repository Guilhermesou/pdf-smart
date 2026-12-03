/** Strict 1-based page ranges. Invalid input never produces a partial selection. */
export function parsePageSelection(input: string, total: number): number[] {
  if (!input.trim())
    throw new Error('Informe páginas ou intervalos, como 1, 3, 5–10.');
  const chosen = new Set<number>();
  for (const token of input.replace(/[–—]/g, '-').split(/[,;]/)) {
    const match = token.trim().match(/^(\d+)\s*(?:-\s*(\d+))?$/);
    if (!match)
      throw new Error(`Trecho inválido: “${token.trim()}”. Use 1, 3, 5–10.`);
    const start = Number(match[1]),
      end = Number(match[2] ?? match[1]);
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 1 ||
      end > total ||
      start > end
    )
      throw new Error(
        `Use páginas de 1 a ${total} e intervalos em ordem crescente.`,
      );
    for (let n = start; n <= end; n++) chosen.add(n);
  }
  return [...chosen].sort((a, b) => a - b);
}
export function formatPageSelection(pages: number[]): string {
  const nums = [...new Set(pages)].sort((a, b) => a - b),
    ranges: string[] = [];
  for (let i = 0; i < nums.length; i++) {
    const start = nums[i];
    let end = start;
    while (nums[i + 1] === end + 1) end = nums[++i];
    ranges.push(start === end ? `${start}` : `${start}–${end}`);
  }
  return ranges.join(', ');
}

export function paritySelection(
  total: number,
  parity: 'odd' | 'even',
): number[] {
  return Array.from({ length: total }, (_, i) => i + 1).filter(
    (n) => n % 2 === (parity === 'odd' ? 1 : 0),
  );
}

/**
 * Ids from `anchor` to `target` inclusive, in list order (either direction).
 * Falls back to just `target` when the anchor isn't in the list anymore.
 */
export function rangeBetween(
  ids: readonly string[],
  anchor: string | null,
  target: string,
): string[] {
  const end = ids.indexOf(target);
  if (end < 0) return [];
  const start = anchor === null ? -1 : ids.indexOf(anchor);
  if (start < 0) return [target];
  const [from, to] = start <= end ? [start, end] : [end, start];
  return ids.slice(from, to + 1);
}
