/**
 * Page markup: items the user adds on top of a page (text, highlights, drawings,
 * shapes, images, redactions and signatures). No DOM or PDF library here, so the
 * editor, thumbnails, the export worker and the compression painter share it.
 *
 * Coordinates are PDF points in the page's *base frame*: the page as PDF.js shows
 * it with its own /Rotate and no extra rotation from the editor, origin at the
 * top-left corner, y growing downwards. The editor's rotation is applied on top.
 */

type Box = { x: number; y: number; w: number; h: number };

export type TextFont = 'sans' | 'serif' | 'mono';
export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow';

export type TextMark = Box & {
  id: string;
  kind: 'text';
  text: string;
  font: TextFont;
  /** Font size in points. */
  size: number;
  bold: boolean;
  italic: boolean;
  color: string;
  /** Page rotation when the item was created; keeps it upright for that view. */
  angle: number;
};
export type HighlightMark = Box & { id: string; kind: 'highlight'; color: string };
export type RedactMark = Box & { id: string; kind: 'redact' };
export type InkMark = {
  id: string;
  kind: 'ink';
  /** Flat list of x, y pairs. */
  points: number[];
  color: string;
  width: number;
};
/** Lines and arrows go from (x, y) to (x + w, y + h); w and h may be negative. */
export type ShapeMark = Box & {
  id: string;
  kind: 'shape';
  shape: ShapeKind;
  color: string;
  width: number;
};
export type ImageMark = Box & {
  id: string;
  kind: 'image' | 'signature';
  /** PNG or JPEG data URL. */
  src: string;
  angle: number;
  /** Placed on a detected empty signature field. */
  field?: boolean;
  /** Initials added to the other pages. */
  rubric?: boolean;
};
export type Mark =
  | TextMark
  | HighlightMark
  | RedactMark
  | InkMark
  | ShapeMark
  | ImageMark;

/** Items of one page, with the base-frame size they were measured against. */
export type Markup = { width: number; height: number; items: Mark[] };

/** Words found by OCR, normalized to 0–1 of the base frame. */
export type TextLayerWord = { t: string; x: number; y: number; w: number; h: number };
export type TextLayer = { words: TextLayerWord[] };

/** 2D affine matrix [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Matrix = [number, number, number, number, number, number];

export const normalizeAngle = (angle: number) => ((angle % 360) + 360) % 360;

export function multiply(m: Matrix, n: Matrix): Matrix {
  // m ∘ n: apply n first, then m.
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2] || 1;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

/**
 * Base frame → display frame (both y-down) for a clockwise rotation. `width` and
 * `height` are the base frame's size.
 */
export function displayMatrix(rotation: number, width: number, height: number): Matrix {
  switch (normalizeAngle(rotation)) {
    case 90:
      return [0, 1, -1, 0, height, 0];
    case 180:
      return [-1, 0, 0, -1, width, height];
    case 270:
      return [0, -1, 1, 0, 0, width];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

export function displaySize(rotation: number, width: number, height: number) {
  return normalizeAngle(rotation) % 180
    ? { width: height, height: width }
    : { width, height };
}

/**
 * The local frame of a text, image or signature: its upright content box, of size
 * `local.width` × `local.height`, mapped into the base frame (y-down).
 */
export function localFrame(mark: Box & { angle: number }) {
  const angle = normalizeAngle(mark.angle);
  const swap = angle % 180 !== 0;
  const width = swap ? mark.h : mark.w;
  const height = swap ? mark.w : mark.h;
  const rad = (-angle * Math.PI) / 180;
  const cos = Math.round(Math.cos(rad));
  const sin = Math.round(Math.sin(rad));
  const cx = mark.x + mark.w / 2;
  const cy = mark.y + mark.h / 2;
  // translate(c) · rotate(-angle) · translate(-local/2)
  const rotate: Matrix = [cos, sin, -sin, cos, 0, 0];
  const matrix = multiply(
    [1, 0, 0, 1, cx, cy],
    multiply(rotate, [1, 0, 0, 1, -width / 2, -height / 2]),
  );
  return { width, height, matrix };
}

/** The box a local content size occupies in the base frame, centred on (cx, cy). */
export function boxForLocal(
  cx: number,
  cy: number,
  width: number,
  height: number,
  angle: number,
): Box {
  const swap = normalizeAngle(angle) % 180 !== 0;
  const w = swap ? height : width;
  const h = swap ? width : height;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function markBounds(mark: Mark): Box {
  if (mark.kind === 'ink') {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (let i = 0; i < mark.points.length; i += 2) {
      minX = Math.min(minX, mark.points[i]);
      maxX = Math.max(maxX, mark.points[i]);
      minY = Math.min(minY, mark.points[i + 1]);
      maxY = Math.max(maxY, mark.points[i + 1]);
    }
    const pad = mark.width / 2;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
  }
  if (mark.kind === 'shape' && (mark.shape === 'line' || mark.shape === 'arrow')) {
    const pad = Math.max(mark.width, 4);
    return {
      x: Math.min(mark.x, mark.x + mark.w) - pad,
      y: Math.min(mark.y, mark.y + mark.h) - pad,
      w: Math.abs(mark.w) + pad * 2,
      h: Math.abs(mark.h) + pad * 2,
    };
  }
  return { x: mark.x, y: mark.y, w: mark.w, h: mark.h };
}

export function translateMark<T extends Mark>(mark: T, dx: number, dy: number): T {
  if (mark.kind === 'ink')
    return {
      ...mark,
      points: mark.points.map((value, i) => value + (i % 2 ? dy : dx)),
    };
  return { ...mark, x: mark.x + dx, y: mark.y + dy };
}

/** Scales a mark so its bounds become `box`. Ink points are scaled too. */
export function resizeMark<T extends Mark>(mark: T, box: Box): T {
  // Ink and lines have bounds padded by their stroke: scale the geometry inside.
  const pad =
    mark.kind === 'ink'
      ? mark.width / 2
      : mark.kind === 'shape' && (mark.shape === 'line' || mark.shape === 'arrow')
        ? Math.max(mark.width, 4)
        : null;
  if (pad === null) return { ...mark, ...box };
  const from = markBounds(mark);
  const fromX = from.x + pad,
    fromY = from.y + pad;
  const toX = box.x + pad,
    toY = box.y + pad;
  // A straight horizontal or vertical stroke has no extent to scale on that axis.
  const scale = (to: number, size: number) => (size > 1e-6 ? Math.max(0, to) / size : 1);
  const sx = scale(box.w - pad * 2, from.w - pad * 2);
  const sy = scale(box.h - pad * 2, from.h - pad * 2);
  if (mark.kind === 'ink')
    return {
      ...mark,
      points: mark.points.map((value, i) =>
        i % 2 ? toY + (value - fromY) * sy : toX + (value - fromX) * sx,
      ),
    };
  if (mark.kind !== 'shape') return mark;
  return {
    ...mark,
    x: toX + (mark.x - fromX) * sx,
    y: toY + (mark.y - fromY) * sy,
    w: mark.w * sx,
    h: mark.h * sy,
  };
}

const fixed = (value: number) => Math.round(value * 100) / 100;

/** SVG path data for vector marks, in base-frame coordinates. */
export function markPath(mark: Mark): string {
  switch (mark.kind) {
    case 'highlight':
    case 'redact':
      return rectPath(mark.x, mark.y, mark.w, mark.h);
    case 'ink':
      return inkPath(mark.points);
    case 'shape':
      switch (mark.shape) {
        case 'rect':
          return rectPath(mark.x, mark.y, mark.w, mark.h);
        case 'ellipse':
          return ellipsePath(mark.x, mark.y, mark.w, mark.h);
        case 'line':
          return `M${fixed(mark.x)} ${fixed(mark.y)}L${fixed(mark.x + mark.w)} ${fixed(mark.y + mark.h)}`;
        case 'arrow':
          return arrowPath(mark.x, mark.y, mark.x + mark.w, mark.y + mark.h, mark.width);
      }
      return '';
    default:
      return '';
  }
}

function rectPath(x: number, y: number, w: number, h: number) {
  return `M${fixed(x)} ${fixed(y)}H${fixed(x + w)}V${fixed(y + h)}H${fixed(x)}Z`;
}

function ellipsePath(x: number, y: number, w: number, h: number) {
  const k = 0.5522847498;
  const rx = w / 2,
    ry = h / 2,
    cx = x + rx,
    cy = y + ry;
  const ox = rx * k,
    oy = ry * k;
  const f = fixed;
  return (
    `M${f(cx - rx)} ${f(cy)}` +
    `C${f(cx - rx)} ${f(cy - oy)} ${f(cx - ox)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)}` +
    `C${f(cx + ox)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - oy)} ${f(cx + rx)} ${f(cy)}` +
    `C${f(cx + rx)} ${f(cy + oy)} ${f(cx + ox)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)}` +
    `C${f(cx - ox)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + oy)} ${f(cx - rx)} ${f(cy)}Z`
  );
}

function arrowPath(x1: number, y1: number, x2: number, y2: number, width: number) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.max(8, width * 4);
  const spread = Math.PI / 7;
  const ax = x2 - head * Math.cos(angle - spread),
    ay = y2 - head * Math.sin(angle - spread),
    bx = x2 - head * Math.cos(angle + spread),
    by = y2 - head * Math.sin(angle + spread);
  const f = fixed;
  return `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}M${f(ax)} ${f(ay)}L${f(x2)} ${f(y2)}L${f(bx)} ${f(by)}`;
}

/** Smooth freehand path through the points, using midpoints as curve ends. */
function inkPath(points: number[]) {
  if (points.length < 2) return '';
  const f = fixed;
  if (points.length <= 4)
    return `M${f(points[0])} ${f(points[1])}L${f(points[points.length - 2])} ${f(points[points.length - 1])}`;
  let d = `M${f(points[0])} ${f(points[1])}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    const mx = (points[i] + points[i + 2]) / 2;
    const my = (points[i + 1] + points[i + 3]) / 2;
    d += `Q${f(points[i])} ${f(points[i + 1])} ${f(mx)} ${f(my)}`;
  }
  d += `L${f(points[points.length - 2])} ${f(points[points.length - 1])}`;
  return d;
}

/** Whether a mark is drawn by filling its path (others are stroked). */
export const isFilled = (mark: Mark) =>
  mark.kind === 'highlight' || mark.kind === 'redact';

export const LINE_HEIGHT = 1.25;
/** Baseline of the first line, from the top of a text box, as a share of the size. */
export const FIRST_BASELINE = 0.92;
export const TEXT_PADDING = 2;

export const textLines = (text: string) => text.split(/\r?\n/);

export const fontFamilies: Record<TextFont, string> = {
  sans: "'Geist Variable', Geist, Helvetica, Arial, sans-serif",
  serif: "'Times New Roman', Times, serif",
  mono: "'Courier New', Courier, monospace",
};

export function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value.padEnd(6, '0');
  const n = Number.parseInt(full.slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const redactions = (markup?: Markup) =>
  markup?.items.filter((mark): mark is RedactMark => mark.kind === 'redact') ?? [];

export const HIGHLIGHT_OPACITY = 0.42;
