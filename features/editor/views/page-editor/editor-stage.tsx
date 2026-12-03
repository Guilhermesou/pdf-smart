'use client';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { PageItem } from '@/lib/pdf/types';
import {
  LINE_HEIGHT,
  TEXT_PADDING,
  apply,
  boxForLocal,
  displayMatrix,
  displaySize,
  fontFamilies,
  invert,
  markBounds,
  normalizeAngle,
  resizeMark,
  translateMark,
  type ImageMark,
  type Mark,
  type TextMark,
} from '@/lib/pdf/markup';
import { measureText } from '@/lib/text-measure';
import { imageAspect } from '@/lib/signature';
import type { Frame, PageEditorModel } from '../../view-model/use-page-editor';
import { MarkShape, matrixAttr } from '../markup-layer';

type Point = { x: number; y: number };
type Gesture =
  | { kind: 'create'; origin: Point; mark: Mark }
  | { kind: 'ink'; mark: Extract<Mark, { kind: 'ink' }> }
  | { kind: 'move'; origin: Point; original: Mark; moved: boolean }
  | { kind: 'resize'; handle: string; original: Mark; bounds: ReturnType<typeof markBounds> };

const newId = () => crypto.randomUUID();
const HANDLES = ['nw', 'ne', 'sw', 'se'] as const;

/** Display rectangle (y-down, points) of a base-frame box. */
function displayRect(m: ReturnType<typeof displayMatrix>, box: { x: number; y: number; w: number; h: number }) {
  const [ax, ay] = apply(m, box.x, box.y);
  const [bx, by] = apply(m, box.x + box.w, box.y + box.h);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
}

export function EditorStage({
  editor,
  page,
  frame,
  scale,
  renderPage,
  onPickImage,
}: {
  editor: PageEditorModel;
  page: PageItem;
  frame: Frame;
  /** Screen pixels per point. */
  scale: number;
  renderPage: (page: PageItem, width?: number) => Promise<HTMLCanvasElement>;
  /** Asks for an image; it is placed centred on `at`. */
  onPickImage: (at: Point) => void;
}) {
  const {
    tool,
    selectedMark,
    setSelectedMark,
    current,
    textStyle,
    strokeColor,
    highlightColor,
    thickness,
    strokeWidth,
    shape,
    pendingImage,
    setPendingImage,
  } = editor;
  const rotation = normalizeAngle(page.rotation);
  const shown = displaySize(rotation, frame.width, frame.height);
  const m = displayMatrix(rotation, frame.width, frame.height);
  const back = invert(m);
  const items = page.markup?.items ?? [];
  const svg = useRef<SVGSVGElement>(null);
  const bitmap = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [draft, setDraft] = useState<Mark | null>(null);
  const [editing, setEditing] = useState<{ mark: TextMark; isNew: boolean } | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  /** The text being typed; cleared as soon as it is committed, so blur can't commit twice. */
  const editingNow = useRef(editing);
  useLayoutEffect(() => {
    editingNow.current = editing;
  });

  // The page picture, re-rendered (debounced) when the zoom settles.
  const renderWidth = Math.min(3200, Math.round(frame.width * scale * (globalThis.devicePixelRatio || 1)));
  useEffect(() => {
    const holder = bitmap.current;
    if (!holder) return;
    if (!page.source) {
      holder.replaceChildren();
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void renderPage(page, renderWidth)
        .then((canvas) => {
          if (!active) {
            canvas.width = 0;
            return;
          }
          canvas.setAttribute('aria-hidden', 'true');
          holder.replaceChildren(canvas);
        })
        .catch(() => {});
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // Re-render only when what is drawn changes, not on every page object update.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [page.source, page.index, page.rotation, renderWidth, renderPage]);

  const editingId = editing?.mark.id;
  useEffect(() => {
    if (editingId) textarea.current?.focus();
  }, [editingId]);

  const toBase = (e: { clientX: number; clientY: number }): Point => {
    const rect = svg.current!.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) * shown.width) / rect.width;
    const dy = ((e.clientY - rect.top) * shown.height) / rect.height;
    const [x, y] = apply(back, dx, dy);
    return { x, y };
  };
  const clamp = (p: Point): Point => ({
    x: Math.min(frame.width, Math.max(0, p.x)),
    y: Math.min(frame.height, Math.max(0, p.y)),
  });

  function startText(at: Point) {
    const style = { ...textStyle, text: '' };
    const size = measureText({ ...style, text: 'M' });
    const [dx, dy] = apply(m, at.x, at.y);
    const top = dy - textStyle.size * 0.75;
    const [cx, cy] = apply(back, dx + size.width / 2, top + size.height / 2);
    setEditing({
      isNew: true,
      mark: {
        id: newId(),
        kind: 'text',
        ...style,
        angle: rotation,
        ...boxForLocal(cx, cy, size.width, size.height, rotation),
      },
    });
    setSelectedMark(null);
  }

  function finishText() {
    const active = editingNow.current;
    if (!active) return;
    editingNow.current = null;
    const { mark, isNew } = active;
    setEditing(null);
    if (!mark.text.trim()) {
      if (!isNew) editor.removeMark(page, frame, mark.id);
      return;
    }
    const size = measureText(mark);
    // Keep the top-left corner where the user put it.
    const rect = displayRect(m, mark);
    const upright = normalizeAngle(mark.angle) === rotation;
    const [cx, cy] = upright
      ? apply(back, rect.x + size.width / 2, rect.y + size.height / 2)
      : [mark.x + mark.w / 2, mark.y + mark.h / 2];
    const next = { ...mark, ...boxForLocal(cx, cy, size.width, size.height, mark.angle) };
    if (isNew) editor.addMarks(page, frame, [next]);
    else editor.replaceMark(page, frame, next);
    setSelectedMark(next.id);
  }

  async function placeImage(src: string, at: Point) {
    const aspect = await imageAspect(src).catch(() => 1);
    let w = shown.width * 0.3;
    let h = w / aspect;
    if (h > shown.height * 0.4) {
      h = shown.height * 0.4;
      w = h * aspect;
    }
    const mark: ImageMark = {
      id: newId(),
      kind: 'image',
      src,
      angle: rotation,
      ...boxForLocal(at.x, at.y, w, h, rotation),
    };
    editor.addMarks(page, frame, [mark]);
    setSelectedMark(mark.id);
    setPendingImage(null);
  }

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    if (editing) {
      finishText();
      return;
    }
    const target = e.target as Element;
    const hit = target.closest('[data-mark]')?.getAttribute('data-mark') ?? null;
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle');
    const p = toBase(e);
    const hitMark = hit ? items.find((mark) => mark.id === hit) : undefined;
    e.currentTarget.setPointerCapture(e.pointerId);

    if (handle && current) {
      gesture.current = { kind: 'resize', handle, original: current, bounds: markBounds(current) };
      return;
    }
    const startMove = (mark: Mark) => {
      setSelectedMark(mark.id);
      gesture.current = { kind: 'move', origin: p, original: mark, moved: false };
    };
    switch (tool) {
      case 'select':
        if (hitMark) {
          if (e.detail === 2 && hitMark.kind === 'text') {
            e.preventDefault();
            setEditing({ mark: hitMark, isNew: false });
            return;
          }
          startMove(hitMark);
        } else setSelectedMark(null);
        return;
      case 'text':
        if (hitMark?.kind === 'text' && selectedMark !== hitMark.id) {
          startMove(hitMark);
          return;
        }
        // Keep the browser from moving focus to the page after the text box takes it.
        e.preventDefault();
        if (hitMark?.kind === 'text') setEditing({ mark: hitMark, isNew: false });
        else startText(p);
        return;
      case 'sign':
        if (hitMark && (hitMark.kind === 'signature' || hitMark.kind === 'text')) startMove(hitMark);
        else void editor.placeSignature(page, p);
        return;
      case 'image':
        if (hitMark?.kind === 'image') startMove(hitMark);
        else if (pendingImage) void placeImage(pendingImage, p);
        else onPickImage(p);
        return;
      case 'draw':
        setSelectedMark(null);
        gesture.current = {
          kind: 'ink',
          mark: {
            id: newId(),
            kind: 'ink',
            points: [p.x, p.y],
            color: strokeColor,
            width: strokeWidth(thickness),
          },
        };
        setDraft(gesture.current.mark);
        return;
      default: {
        setSelectedMark(null);
        const base = { id: newId(), x: p.x, y: p.y, w: 0, h: 0 };
        const mark: Mark =
          tool === 'highlight'
            ? { ...base, kind: 'highlight', color: highlightColor }
            : tool === 'redact'
              ? { ...base, kind: 'redact' }
              : { ...base, kind: 'shape', shape, color: strokeColor, width: strokeWidth(thickness) };
        gesture.current = { kind: 'create', origin: p, mark };
        setDraft(mark);
      }
    }
  }

  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g) return;
    const p = clamp(toBase(e));
    if (g.kind === 'ink') {
      const pts = g.mark.points;
      const lx = pts[pts.length - 2],
        ly = pts[pts.length - 1];
      if (Math.hypot(p.x - lx, p.y - ly) * scale < 2) return;
      g.mark = { ...g.mark, points: [...pts, p.x, p.y] };
      setDraft(g.mark);
    } else if (g.kind === 'create') {
      const { origin, mark } = g;
      if (mark.kind === 'shape' && (mark.shape === 'line' || mark.shape === 'arrow'))
        g.mark = { ...mark, w: p.x - origin.x, h: p.y - origin.y };
      else
        g.mark = {
          ...mark,
          x: Math.min(origin.x, p.x),
          y: Math.min(origin.y, p.y),
          w: Math.abs(p.x - origin.x),
          h: Math.abs(p.y - origin.y),
        } as Mark;
      setDraft(g.mark);
    } else if (g.kind === 'move') {
      const dx = p.x - g.origin.x,
        dy = p.y - g.origin.y;
      if (!g.moved && Math.hypot(dx, dy) * scale < 3) return;
      g.moved = true;
      setDraft(translateMark(g.original, dx, dy));
    } else {
      const b = g.bounds;
      const west = g.handle.includes('w'),
        north = g.handle.includes('n');
      const fixedX = west ? b.x + b.w : b.x,
        fixedY = north ? b.y + b.h : b.y;
      let w = Math.max(4, Math.abs(p.x - fixedX));
      let h = Math.max(4, Math.abs(p.y - fixedY));
      if (g.original.kind === 'image' || g.original.kind === 'signature') {
        const aspect = b.w / Math.max(1e-6, b.h);
        if (w / h > aspect) h = w / aspect;
        else w = h * aspect;
      }
      setDraft(
        resizeMark(g.original, {
          x: west ? fixedX - w : fixedX,
          y: north ? fixedY - h : fixedY,
          w,
          h,
        }),
      );
    }
  }

  function onPointerUp() {
    const g = gesture.current;
    gesture.current = null;
    const result = draft;
    setDraft(null);
    if (!g || !result) return;
    if (g.kind === 'ink') {
      if (g.mark.points.length >= 4) editor.addMarks(page, frame, [g.mark]);
    } else if (g.kind === 'create') {
      const b = markBounds(g.mark);
      const tiny = g.mark.kind === 'shape' && (g.mark.shape === 'line' || g.mark.shape === 'arrow')
        ? Math.hypot(g.mark.w, g.mark.h) * scale < 6
        : b.w * scale < 6 || b.h * scale < 4;
      if (!tiny) {
        editor.addMarks(page, frame, [g.mark]);
        if (g.mark.kind !== 'highlight') setSelectedMark(g.mark.id);
      }
    } else if (g.kind === 'move') {
      if (g.moved) editor.replaceMark(page, frame, result);
    } else editor.replaceMark(page, frame, result);
  }

  // Delete, arrows and Escape act on the selected item.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable))
        return;
      if (!current) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        editor.removeMark(page, frame, current.id);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setSelectedMark(null);
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = (e.shiftKey ? 10 : 1) / Math.max(0.25, scale);
        const [ddx, ddy] =
          e.key === 'ArrowLeft' ? [-step, 0] : e.key === 'ArrowRight' ? [step, 0] : e.key === 'ArrowUp' ? [0, -step] : [0, step];
        // Arrows move in the direction shown on screen.
        const [ox, oy] = apply(back, 0, 0);
        const [tx, ty] = apply(back, ddx, ddy);
        editor.replaceMark(page, frame, translateMark(current, tx - ox, ty - oy));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const drawn = items.map((mark) => (draft && draft.id === mark.id ? draft : mark));
  const isNewDraft = draft && !items.some((mark) => mark.id === draft.id);
  const selectedShown = current ? (draft?.id === current.id ? draft : current) : null;
  const handleSize = 9 / scale;
  const resizable =
    selectedShown && selectedShown.kind !== 'text' && (tool === 'select' || tool === 'sign' || tool === 'image' || tool === 'text');
  const selBox = selectedShown ? markBounds(selectedShown) : null;
  const selRect = selBox ? displayRect(m, selBox) : null;
  const editRect = editing ? displayRect(m, editing.mark) : null;

  return (
    <div
      className="stage-page"
      data-tool={tool}
      style={{ width: shown.width * scale, height: shown.height * scale }}
    >
      <div className="stage-bitmap" ref={bitmap} />
      <svg
        ref={svg}
        className="stage-overlay"
        viewBox={`0 0 ${shown.width} ${shown.height}`}
        preserveAspectRatio="none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="application"
        aria-label={`Página para edição. Ferramenta: ${tool}`}
      >
        <g transform={matrixAttr(m)}>
          {drawn.map((mark) => {
            const b = markBounds(mark);
            return (
              <g key={mark.id} data-mark={mark.id}>
                <MarkShape mark={mark} hidden={editing?.mark.id === mark.id} />
                <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="transparent" className="mark-hit" />
              </g>
            );
          })}
          {isNewDraft && <MarkShape mark={draft} />}
          {selBox && !editing && (
            <g className="selection">
              <rect
                x={selBox.x}
                y={selBox.y}
                width={selBox.w}
                height={selBox.h}
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
              {resizable &&
                HANDLES.map((h) => (
                  <rect
                    key={h}
                    data-handle={h}
                    className={`handle handle-${h}`}
                    x={(h.includes('w') ? selBox.x : selBox.x + selBox.w) - handleSize / 2}
                    y={(h.includes('n') ? selBox.y : selBox.y + selBox.h) - handleSize / 2}
                    width={handleSize}
                    height={handleSize}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
            </g>
          )}
        </g>
      </svg>

      {editing && editRect && (
        <textarea
          ref={textarea}
          className="text-editor"
          aria-label="Texto da caixa"
          value={editing.mark.text}
          rows={Math.max(1, editing.mark.text.split('\n').length)}
          style={{
            left: editRect.x * scale,
            top: editRect.y * scale,
            width: Math.max(120, (measureText(editing.mark).width + editing.mark.size) * scale),
            fontFamily: fontFamilies[editing.mark.font],
            fontSize: editing.mark.size * scale,
            fontWeight: editing.mark.bold ? 700 : 400,
            fontStyle: editing.mark.italic ? 'italic' : 'normal',
            lineHeight: LINE_HEIGHT,
            padding: TEXT_PADDING * scale,
            color: editing.mark.color,
          }}
          onChange={(e) => setEditing({ ...editing, mark: { ...editing.mark, text: e.target.value } })}
          onBlur={finishText}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
              e.preventDefault();
              finishText();
            }
          }}
        />
      )}

      {selectedShown?.kind === 'signature' && selRect && !draft && (
        <>
          <div
            className="float-bar"
            style={{ left: (selRect.x + selRect.w / 2) * scale, top: selRect.y * scale }}
            role="toolbar"
            aria-label="Assinatura"
          >
            <button className="float-primary" onClick={() => setSelectedMark(null)}>
              Aplicar
            </button>
            <button onClick={() => void editor.swapSignature()} disabled={!editor.signatureSrc}>
              Trocar
            </button>
            <button className="float-danger" onClick={() => editor.removeMark(page, frame, selectedShown.id)}>
              Remover
            </button>
          </div>
          {(selectedShown as ImageMark).field && (
            <span
              className="field-pill"
              style={{ left: (selRect.x + selRect.w / 2) * scale, top: (selRect.y + selRect.h) * scale + 8 }}
            >
              Campo vazio detectado: encaixado aqui
            </span>
          )}
        </>
      )}
    </div>
  );
}

export type { Point };
