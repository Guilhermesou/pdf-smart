import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePageSelection,
  formatPageSelection,
} from '../lib/pdf/selection.ts';
test('accepts numbers, ranges, duplicates and typographic dashes', () => {
  assert.deepEqual(parsePageSelection('1, 3, 5–8; 7', 10), [1, 3, 5, 6, 7, 8]);
  assert.equal(formatPageSelection([8, 1, 7, 3, 6, 5, 7]), '1, 3, 5–8');
});
test('rejects invalid or out-of-range selections atomically', () => {
  for (const input of [
    '',
    '0',
    '3-1',
    '1, 11',
    '-2',
    '1,,2',
    '1-3x',
    '1.5',
    '99999999999999999',
  ])
    assert.throws(() => parsePageSelection(input, 10));
});

test('odd/even selection uses one-based current order and includes last odd page', async () => {
  const { paritySelection } = await import('../lib/pdf/selection.ts');
  assert.deepEqual(paritySelection(7, 'odd'), [1, 3, 5, 7]);
  assert.deepEqual(paritySelection(7, 'even'), [2, 4, 6]);
  assert.deepEqual(paritySelection(0, 'odd'), []);
  assert.equal(paritySelection(600, 'even').length, 300);
});

test('shift range covers anchor to target in either direction', async () => {
  const { rangeBetween } = await import('../lib/pdf/selection.ts');
  const ids = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(rangeBetween(ids, 'b', 'd'), ['b', 'c', 'd']);
  assert.deepEqual(rangeBetween(ids, 'e', 'c'), ['c', 'd', 'e']);
  assert.deepEqual(rangeBetween(ids, 'c', 'c'), ['c']);
  assert.deepEqual(rangeBetween(ids, null, 'c'), ['c'], 'no anchor yet');
  assert.deepEqual(rangeBetween(ids, 'gone', 'c'), ['c'], 'anchor removed');
  assert.deepEqual(rangeBetween(ids, 'a', 'gone'), []);
});

test('text search ignores case and accents, counts hits and includes OCR text', async () => {
  const { searchPages } = await import('../lib/pdf/search.ts');
  const pages = [
    { id: '1', text: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS. Contrato nº 4.' },
    { id: '2', text: 'Página em branco' },
    { id: '3', text: 'Assinatura das partes', ocrText: 'contrato   assinado' },
  ];
  const hits = searchPages(pages, 'Contrato');
  assert.deepEqual(
    hits.map((m) => [m.id, m.count]),
    [
      ['1', 2],
      ['3', 1],
    ],
  );
  assert.deepEqual(
    searchPages(pages, 'prestacao').map((m) => m.id),
    ['1'],
  );
  assert.deepEqual(
    searchPages(pages, 'contrato assinado').map((m) => m.id),
    ['3'],
    'whitespace runs collapse',
  );
  assert.match(hits[0].snippet, /contrato de prestacao/);
  assert.deepEqual(searchPages(pages, '   '), []);
  assert.deepEqual(searchPages(pages, 'inexistente'), []);
});
