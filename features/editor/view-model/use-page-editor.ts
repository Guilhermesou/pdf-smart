'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PageItem } from '@/lib/pdf/types';
import {
  boxForLocal,
  displayMatrix,
  displaySize,
  invert,
  apply,
  normalizeAngle,
  type ImageMark,
  type Mark,
  type ShapeKind,
  type TextFont,
  type TextMark,
} from '@/lib/pdf/markup';
import {
  imageAspect,
  loadSignatureSettings,
  saveSignatureSettings,
  today,
  typedSignature,
  type SignatureSettings,
} from '@/lib/signature';
import { measureText } from '@/lib/text-measure';
import type { SignatureField } from '@/lib/pdf/signatures';
import type { EditorServices } from '../model/editor-services';
import { contentKey, updateMarkup } from '../model/document';
import type { Notify } from './notice';

export type EditorTool =
  | 'select'
  | 'text'
  | 'highlight'
  | 'draw'
  | 'shape'
  | 'image'
  | 'redact'
  | 'sign';
export type Frame = { width: number; height: number };
export type TextStyle = Pick<TextMark, 'font' | 'size' | 'bold' | 'italic' | 'color'>;

export const TEXT_COLORS = ['#20242b', '#b02a2a', '#1f3a8a', '#306647'];
export const STROKE_COLORS = ['#facc15', '#b02a2a', '#1f3a8a', '#20242b'];

type Props = {
  pages: PageItem[];
  selected: Set<string>;
  /** Commits a new document state as one undoable edit. */
  commit: (pages: PageItem[]) => void;
  services: Pick<EditorServices, 'pageSize'>;
  fieldsOf: (page: PageItem) => SignatureField[] | undefined;
  markSigned: (page: PageItem, indices: number[]) => void;
  notify: Notify;
};

const newId = () => crypto.randomUUID();

export function usePageEditor({
  pages,
  selected,
  commit,
  services,
  fieldsOf,
  markSigned,
  notify,
}: Props) {
  const [pageId, setPageId] = useState<string | null>(null);
  const [tool, setTool] = useState<EditorTool>('text');
  const [selectedMark, setSelectedMark] = useState<string | null>(null);
  const [textStyle, setTextStyle] = useState<TextStyle>({
    font: 'sans',
    size: 13,
    bold: false,
    italic: false,
    color: TEXT_COLORS[0],
  });
  const [strokeColor, setStrokeColor] = useState(STROKE_COLORS[3]);
  const [highlightColor, setHighlightColor] = useState(STROKE_COLORS[0]);
  const [thickness, setThickness] = useState(4);
  const [shape, setShape] = useState<ShapeKind>('rect');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [signature, setSignatureState] = useState<SignatureSettings>(loadSignatureSettings);
  const [signatureSrc, setSignatureSrc] = useState<string | null>(null);
  const [includeDate, setIncludeDate] = useState(true);
  const [rubric, setRubric] = useState(false);
  const [frames, setFrames] = useState<Map<string, Frame>>(() => new Map());
  const latest = useRef(pages);
  useLayoutEffect(() => {
    latest.current = pages;
  });

  const index = pageId ? pages.findIndex((p) => p.id === pageId) : -1;
  const page = index >= 0 ? pages[index] : null;
  const open = page !== null;

  // The page left the document (deleted or undone): close the editor.
  if (pageId && index < 0) {
    setPageId(null);
    setSelectedMark(null);
  }

  useEffect(() => {
    let active = true;
    const source =
      signature.tab === 'type'
        ? typedSignature(signature.name, signature.style)
        : Promise.resolve(
            (signature.tab === 'draw' ? signature.drawn : signature.image) ?? null,
          );
    void source.then((src) => {
      if (active) setSignatureSrc(src);
    });
    return () => {
      active = false;
    };
  }, [signature]);

  const setSignature = (change: Partial<SignatureSettings>) =>
    setSignatureState((current) => {
      const next = { ...current, ...change };
      saveSignatureSettings(next);
      return next;
    });

  /** Size of a page's base frame, in points; cached by source page. */
  async function frameOf(target: PageItem): Promise<Frame> {
    if (target.markup) return { width: target.markup.width, height: target.markup.height };
    const key = contentKey(target);
    const cached = frames.get(key);
    if (cached) return cached;
    const [width, height] = await services.pageSize({ ...target, rotation: 0 });
    const frame = { width, height };
    setFrames((current) => new Map(current).set(key, frame));
    return frame;
  }
  const knownFrame = (target: PageItem): Frame | undefined =>
    target.markup
      ? { width: target.markup.width, height: target.markup.height }
      : frames.get(contentKey(target));

  // Measure the open page's frame once, when it isn't known yet.
  const missingFrame = page && !knownFrame(page) ? page : null;
  const missingKey = missingFrame ? contentKey(missingFrame) : null;
  useEffect(() => {
    if (!missingFrame || !missingKey) return;
    let active = true;
    services
      .pageSize({ ...missingFrame, rotation: 0 })
      .then(([width, height]) => {
        if (active) setFrames((current) => new Map(current).set(missingKey, { width, height }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // Keyed on the page content; the page object itself changes with every edit.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey, services]);

  function openEditor(start?: EditorTool, target?: string) {
    const first =
      target ??
      pages.find((p) => selected.has(p.id))?.id ??
      pages[0]?.id;
    if (!first) return;
    setPageId(first);
    setSelectedMark(null);
    if (start) setTool(start);
  }
  const closeEditor = () => {
    setPageId(null);
    setSelectedMark(null);
    setPendingImage(null);
  };
  const goTo = (id: string) => {
    setPageId(id);
    setSelectedMark(null);
  };
  const go = (offset: number) => {
    const next = pages[index + offset];
    if (next) goTo(next.id);
  };
  const chooseTool = (next: EditorTool) => {
    setTool(next);
    // Switching to Assinar keeps a selected signature, for its Aplicar/Trocar bar.
    if (next !== 'select' && !(next === 'sign' && current?.kind === 'signature'))
      setSelectedMark(null);
  };

  function change(target: PageItem, frame: Frame, edit: (items: Mark[]) => Mark[]) {
    commit(updateMarkup(latest.current, target.id, frame, edit));
  }
  const addMarks = (target: PageItem, frame: Frame, marks: Mark[]) =>
    change(target, frame, (items) => [...items, ...marks]);
  const replaceMark = (target: PageItem, frame: Frame, mark: Mark) =>
    change(target, frame, (items) => items.map((m) => (m.id === mark.id ? mark : m)));
  const removeMark = (target: PageItem, frame: Frame, id: string) => {
    change(target, frame, (items) => items.filter((m) => m.id !== id));
    if (selectedMark === id) setSelectedMark(null);
  };

  const markOf = (id: string | null) =>
    (id && page?.markup?.items.find((m) => m.id === id)) || null;
  const current = markOf(selectedMark);

  /** Style changes apply to the selected text box too. */
  function updateTextStyle(change: Partial<TextStyle>) {
    const next = { ...textStyle, ...change };
    setTextStyle(next);
    if (page && current?.kind === 'text') {
      const frame = knownFrame(page);
      if (!frame) return;
      const resized = { ...current, ...change };
      const size = measureText(resized);
      const box = boxForLocal(
        current.x + current.w / 2,
        current.y + current.h / 2,
        size.width,
        size.height,
        current.angle,
      );
      replaceMark(page, frame, { ...resized, ...box });
    }
  }
  function updateStroke(change: { color?: string; width?: number }) {
    if (change.color) {
      if (tool === 'highlight' || current?.kind === 'highlight') setHighlightColor(change.color);
      else setStrokeColor(change.color);
    }
    if (change.width !== undefined) setThickness(change.width);
    if (page && current && (current.kind === 'ink' || current.kind === 'shape' || current.kind === 'highlight')) {
      const frame = knownFrame(page);
      if (!frame) return;
      const next = { ...current } as Mark;
      if (change.color && 'color' in next) next.color = change.color;
      if (change.width !== undefined && (next.kind === 'ink' || next.kind === 'shape'))
        next.width = strokeWidth(change.width);
      replaceMark(page, frame, next);
    }
  }

  /** Points to place a box, for the page as currently shown (rotation applied). */
  function placement(
    target: PageItem,
    frame: Frame,
    width: number,
    height: number,
    where: 'bottom-right',
  ) {
    const rotation = normalizeAngle(target.rotation);
    const shown = displaySize(rotation, frame.width, frame.height);
    const margin = Math.min(shown.width, shown.height) * 0.05;
    const cx = where === 'bottom-right' ? shown.width - margin - width / 2 : shown.width / 2;
    const cy = shown.height - margin - height / 2;
    const [bx, by] = apply(invert(displayMatrix(rotation, frame.width, frame.height)), cx, cy);
    return boxForLocal(bx, by, width, height, rotation);
  }

  /** Signature box centred on a base-frame point, sized for the page. */
  async function signatureMarks(
    target: PageItem,
    frame: Frame,
    center: { x: number; y: number },
    width?: number,
    extra?: Partial<ImageMark>,
  ): Promise<Mark[]> {
    if (!signatureSrc) return [];
    const aspect = await imageAspect(signatureSrc).catch(() => 3);
    // Upright for the page as shown, unless a field says otherwise.
    const rotation = normalizeAngle(extra?.angle ?? target.rotation);
    const shown = displaySize(rotation, frame.width, frame.height);
    let w = width ?? shown.width * 0.28;
    let h = w / aspect;
    const maxH = shown.height * 0.08;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    const sig: ImageMark = {
      id: newId(),
      kind: 'signature',
      src: signatureSrc,
      angle: rotation,
      ...boxForLocal(center.x, center.y, w, h, rotation),
      ...extra,
    };
    const marks: Mark[] = [sig];
    if (includeDate) {
      const text = today();
      const style = { text, font: 'sans' as TextFont, size: 10, bold: false, italic: false };
      const size = measureText(style);
      // Beside the signature, in the view's own direction.
      const m = displayMatrix(rotation, frame.width, frame.height);
      const [dx, dy] = apply(m, center.x, center.y);
      const [bx, by] = apply(
        invert(m),
        Math.min(shown.width - size.width / 2 - 4, dx + w / 2 + 8 + size.width / 2),
        dy + h / 2 - size.height / 2,
      );
      marks.push({
        id: newId(),
        kind: 'text',
        ...style,
        color: TEXT_COLORS[0],
        angle: rotation,
        ...boxForLocal(bx, by, size.width, size.height, rotation),
      });
    }
    return marks;
  }

  /** Initials on every other page that doesn't have them yet. */
  async function rubricEdits(except: Set<string>) {
    if (!rubric || !signatureSrc) return new Map<string, { frame: Frame; marks: Mark[] }>();
    const aspect = await imageAspect(signatureSrc).catch(() => 3);
    const edits = new Map<string, { frame: Frame; marks: Mark[] }>();
    for (const other of latest.current) {
      if (except.has(other.id)) continue;
      if (other.markup?.items.some((m) => m.kind === 'signature' && m.rubric)) continue;
      const frame = await frameOf(other);
      const shown = displaySize(other.rotation, frame.width, frame.height);
      const w = shown.width * 0.11;
      const box = placement(other, frame, w, w / aspect, 'bottom-right');
      edits.set(other.id, {
        frame,
        marks: [
          {
            id: newId(),
            kind: 'signature',
            src: signatureSrc,
            angle: normalizeAngle(other.rotation),
            rubric: true,
            ...box,
          },
        ],
      });
    }
    return edits;
  }

  function applyEdits(edits: Map<string, { frame: Frame; marks: Mark[] }>) {
    let next = latest.current;
    for (const [id, { frame, marks }] of edits)
      next = updateMarkup(next, id, frame, (items) => [...items, ...marks]);
    commit(next);
  }

  async function placeSignature(target: PageItem, center: { x: number; y: number }) {
    if (!signatureSrc) {
      notify('Crie sua assinatura no painel ao lado antes de posicionar.');
      return;
    }
    const frame = await frameOf(target);
    const marks = await signatureMarks(target, frame, center);
    const edits = await rubricEdits(new Set([target.id]));
    edits.set(target.id, { frame, marks });
    applyEdits(edits);
    setSelectedMark(marks[0].id);
  }

  /** Places the signature on every detected empty field of the document. */
  async function fillFields() {
    if (!signatureSrc) {
      notify('Crie sua assinatura antes de encaixar nos campos.');
      return;
    }
    const edits = new Map<string, { frame: Frame; marks: Mark[] }>();
    const filled: { page: PageItem; indices: number[] }[] = [];
    let firstMark: { pageId: string; id: string } | null = null;
    for (const target of latest.current) {
      const fields = fieldsOf(target);
      if (!fields?.some((f) => !f.signed)) continue;
      const frame = await frameOf(target);
      const marks: Mark[] = [];
      const indices: number[] = [];
      for (const [i, field] of fields.entries()) {
        if (field.signed) continue;
        const lineWidth = field.w * frame.width;
        const zone = field.h * frame.height;
        const aspect = signatureSrc ? await imageAspect(signatureSrc).catch(() => 3) : 3;
        let w = lineWidth * 0.8;
        let h = w / aspect;
        if (h > zone * 0.85) {
          h = zone * 0.85;
          w = h * aspect;
        }
        const center = {
          x: (field.x + field.w / 2) * frame.width,
          y: field.y * frame.height - h / 2 - 1,
        };
        // Fields are found in the page's own frame, so the signature follows the line.
        const placed = await signatureMarks(target, frame, center, w, {
          field: true,
          angle: 0,
        });
        marks.push(...placed);
        indices.push(i);
        firstMark ??= { pageId: target.id, id: placed[0].id };
      }
      edits.set(target.id, { frame, marks });
      filled.push({ page: target, indices });
    }
    if (!edits.size) {
      notify('Nenhum campo vazio encontrado. Use Verificar › Assinaturas no documento.');
      return;
    }
    const withRubric = await rubricEdits(new Set(edits.keys()));
    for (const [id, edit] of withRubric) edits.set(id, edit);
    applyEdits(edits);
    for (const { page: p, indices } of filled) markSigned(p, indices);
    const count = filled.reduce((n, f) => n + f.indices.length, 0);
    notify(
      `Assinatura encaixada em ${count} ${count === 1 ? 'campo' : 'campos'}. Confira antes de exportar.`,
      'success',
    );
    if (firstMark) {
      setPageId(firstMark.pageId);
      setSelectedMark(firstMark.id);
    }
  }

  /** Puts the current signature in place of the selected one. */
  async function swapSignature() {
    if (!page || current?.kind !== 'signature' || !signatureSrc) return;
    const frame = knownFrame(page);
    if (!frame) return;
    const aspect = await imageAspect(signatureSrc).catch(() => 3);
    const local = normalizeAngle(current.angle) % 180 ? current.h : current.w;
    const box = boxForLocal(
      current.x + current.w / 2,
      current.y + current.h / 2,
      local,
      local / aspect,
      current.angle,
    );
    replaceMark(page, frame, { ...current, ...box, src: signatureSrc });
  }

  const strokeWidth = (value: number) => value * 0.5;

  return {
    open,
    page,
    index,
    pageId,
    tool,
    chooseTool,
    selectedMark,
    setSelectedMark,
    current,
    textStyle,
    updateTextStyle,
    strokeColor,
    highlightColor,
    thickness,
    strokeWidth,
    updateStroke,
    shape,
    setShape,
    pendingImage,
    setPendingImage,
    signature,
    setSignature,
    signatureSrc,
    includeDate,
    setIncludeDate,
    rubric,
    setRubric,
    frameOf,
    knownFrame,
    openEditor,
    closeEditor,
    goTo,
    go,
    addMarks,
    replaceMark,
    removeMark,
    placeSignature,
    fillFields,
    swapSignature,
  };
}

export type PageEditorModel = ReturnType<typeof usePageEditor>;
