import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apply,
  boxForLocal,
  displayMatrix,
  displaySize,
  invert,
  markBounds,
  multiply,
  redactions,
  resizeMark,
  translateMark,
} from '../lib/pdf/markup.ts';
import { groupBySource, moveSource, updateMarkup } from '../features/editor/model/document.ts';
import { findSignatureFields } from '../lib/pdf/signatures.ts';

const close = (actual, expected) =>
  actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-9, `${actual} ≈ ${expected}`));

test('display matrices put the base frame corners where each rotation shows them', () => {
  const W = 600,
    H = 800;
  // The base frame's top-left corner, after turning the page clockwise.
  close(apply(displayMatrix(0, W, H), 0, 0), [0, 0]);
  close(apply(displayMatrix(90, W, H), 0, 0), [H, 0]);
  close(apply(displayMatrix(180, W, H), 0, 0), [W, H]);
  close(apply(displayMatrix(270, W, H), 0, 0), [0, W]);
  for (const rotation of [0, 90, 180, 270, -90, 450]) {
    const m = displayMatrix(rotation, W, H);
    const size = displaySize(rotation, W, H);
    for (const [x, y] of [
      [0, 0],
      [W, H],
      [W, 0],
      [0, H],
    ]) {
      const [dx, dy] = apply(m, x, y);
      assert.ok(dx >= -1e-9 && dx <= size.width + 1e-9 && dy >= -1e-9 && dy <= size.height + 1e-9);
    }
    close(apply(multiply(invert(m), m), 123, 45), [123, 45]);
  }
});

test('boxes placed upright on a turned page are stored in the base frame', () => {
  // A 100×20 box centred on (300, 400), placed while the page shows turned 90°.
  const box = boxForLocal(300, 400, 100, 20, 90);
  const bounds = markBounds({ id: 'a', kind: 'image', src: '', angle: 90, ...box });
  close([bounds.x + bounds.w / 2, bounds.y + bounds.h / 2], [300, 400]);
});

test('moving and resizing keep the mark kind and every point of a drawing', () => {
  const ink = { id: 'i', kind: 'ink', color: '#000', width: 2, points: [10, 10, 20, 30, 30, 10] };
  const moved = translateMark(ink, 5, -5);
  assert.deepEqual(moved.points, [15, 5, 25, 25, 35, 5]);
  const resized = resizeMark(ink, { x: 0, y: 0, w: 40, h: 40 });
  const bounds = markBounds(resized);
  assert.equal(resized.kind, 'ink');
  close([bounds.x, bounds.y, bounds.x + bounds.w, bounds.y + bounds.h], [0, 0, 40, 40]);
});

const page = (id, source, index = 0) => ({
  id,
  source,
  index,
  rotation: 0,
  thumb: '',
  text: '',
  ink: 0,
});

test('moving a source file carries all its pages, gathered together', () => {
  const pages = [page('a1', 'a'), page('b1', 'b'), page('a2', 'a', 1), page('n', null)];
  assert.deepEqual(
    groupBySource(pages).map((g) => [g.key, g.positions]),
    [
      ['a', [1, 3]],
      ['b', [2]],
      ['new', [4]],
    ],
  );
  assert.deepEqual(
    moveSource(pages, 'b', 0).map((p) => p.id),
    ['b1', 'a1', 'a2', 'n'],
  );
  assert.equal(moveSource(pages, 'a', 0), pages, 'no move returns the same document');
});

test('markup edits touch only their page and drop empty markup', () => {
  const pages = [page('a', 'x'), page('b', 'x', 1)];
  const frame = { width: 600, height: 800 };
  const redact = { id: 'r', kind: 'redact', x: 1, y: 2, w: 3, h: 4 };
  const added = updateMarkup(pages, 'b', frame, (items) => [...items, redact]);
  assert.equal(added[0], pages[0]);
  assert.deepEqual(added[1].markup, { width: 600, height: 800, items: [redact] });
  assert.deepEqual(redactions(added[1].markup), [redact]);
  const removed = updateMarkup(added, 'b', frame, () => []);
  assert.equal(removed[1].markup, undefined);
});

/** A white page with dark rectangles. */
function sheet(width, height, rects) {
  const gray = new Uint8Array(width * height).fill(255);
  for (const [x0, y0, w, h] of rects)
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) gray[y * width + x] = 20;
  return gray;
}

test('a labelled signature line is a field; ink above it marks it signed', () => {
  const W = 1000,
    H = 1400;
  const line = [300, 900, 400, 2];
  const label = [380, 912, 240, 14];
  const [empty] = findSignatureFields(sheet(W, H, [line, label]), W, H);
  assert.ok(empty, 'field found');
  assert.equal(empty.signed, false);
  close([empty.x, empty.y], [0.3, 900 / H]);

  // A tall scribble resting on the line.
  const scribble = [[340, 850, 6, 50], [360, 860, 120, 4], [470, 845, 5, 55]];
  const [signed] = findSignatureFields(sheet(W, H, [line, label, ...scribble]), W, H);
  assert.equal(signed.signed, true);
});

test('lines without a label, table rules and stacked form rows are not fields', () => {
  const W = 1000,
    H = 1400;
  assert.equal(findSignatureFields(sheet(W, H, [[300, 900, 400, 2]]), W, H).length, 0);
  const rows = [0, 1, 2, 3].map((i) => [200, 400 + i * 40, 500, 2]);
  const labels = [0, 1, 2, 3].map((i) => [260, 410 + i * 40, 200, 12]);
  assert.equal(findSignatureFields(sheet(W, H, [...rows, ...labels]), W, H).length, 0);
});
