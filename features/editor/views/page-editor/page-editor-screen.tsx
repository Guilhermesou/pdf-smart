'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Highlighter,
  Image as ImageIcon,
  MousePointer2,
  PenLine,
  RectangleHorizontal,
  Signature,
  Square,
  Type,
} from 'lucide-react';
import { boxForLocal, displaySize, normalizeAngle } from '@/lib/pdf/markup';
import { imageAspect, imageFileToDataUrl } from '@/lib/signature';
import type { EditorViewModel } from '../../view-model/use-editor-view-model';
import type { EditorTool } from '../../view-model/use-page-editor';
import { HistoryButtons } from '../workspace-bar';
import { PageThumb } from '../page-thumb';
import { EditorStage, type Point } from './editor-stage';
import { EditorPanel, TOOL_INFO } from './editor-panel';

const TOOLS: { id: EditorTool; icon: React.ReactNode }[] = [
  { id: 'select', icon: <MousePointer2 size={18} aria-hidden="true" /> },
  { id: 'text', icon: <Type size={18} aria-hidden="true" /> },
  { id: 'highlight', icon: <Highlighter size={18} aria-hidden="true" /> },
  { id: 'draw', icon: <PenLine size={18} aria-hidden="true" /> },
  { id: 'shape', icon: <Square size={18} aria-hidden="true" /> },
  { id: 'image', icon: <ImageIcon size={18} aria-hidden="true" /> },
  { id: 'redact', icon: <RectangleHorizontal size={18} aria-hidden="true" /> },
  { id: 'sign', icon: <Signature size={18} aria-hidden="true" /> },
];

const ZOOM_STEPS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 2.5, 3];

/** Edit one page: add text, highlights, drawings, shapes, images, redactions and signatures. */
export function PageEditorScreen({ model }: { model: EditorViewModel }) {
  const { editor, pages, history, future, busy, undo, redo, originOf, renderThumbnail } = model;
  const { page, index } = editor;
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const area = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageTarget = useRef<Point | null>(null);
  const frame = page ? editor.knownFrame(page) : undefined;
  const shown = frame && page ? displaySize(page.rotation, frame.width, frame.height) : null;
  const shownWidth = shown?.width;
  const shownHeight = shown?.height;

  // Fit the page to the stage; the observer also reports the initial size.
  useEffect(() => {
    const node = area.current;
    if (!node || !shownWidth || !shownHeight) return;
    const observer = new ResizeObserver(() => {
      const width = node.clientWidth - 48;
      const height = node.clientHeight - 96;
      setFit(Math.max(0.2, Math.min(width / shownWidth, height / shownHeight)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [shownWidth, shownHeight]);

  // Keep the current page visible in the strip.
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [page?.id]);

  // Page Up / Page Down move between pages.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'PageDown') {
        e.preventDefault();
        editor.go(1);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        editor.go(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!page) return null;
  const scale = zoom ?? fit;
  const origin = originOf(page);
  const stepZoom = (direction: 1 | -1) => {
    const steps = direction > 0 ? ZOOM_STEPS.filter((s) => s > scale + 0.01) : ZOOM_STEPS.filter((s) => s < scale - 0.01).reverse();
    if (steps[0]) setZoom(steps[0]);
  };

  return (
    <div className="editor-screen">
      <header className="app-header editor-header">
        <button className="ghost-btn" onClick={editor.closeEditor}>
          <ChevronLeft size={18} aria-hidden="true" />
          Todas as páginas
        </button>
        <span className="header-divider" aria-hidden="true" />
        <div className="page-nav">
          <button
            className="icon-btn narrow"
            aria-label="Página anterior"
            disabled={index <= 0}
            onClick={() => editor.go(-1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <div className="doc-info">
            <strong>
              Página {index + 1} de {pages.length}
            </strong>
            <span>{origin.label}</span>
          </div>
          <button
            className="icon-btn narrow"
            aria-label="Próxima página"
            disabled={index >= pages.length - 1}
            onClick={() => editor.go(1)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="spacer" />
        <div className="header-icons">
          <HistoryButtons
            canUndo={!!history.length && !busy}
            canRedo={!!future.length && !busy}
            onUndo={undo}
            onRedo={redo}
          />
        </div>
        <button className="btn-primary btn-md" onClick={editor.closeEditor}>
          <Check size={17} strokeWidth={2.4} aria-hidden="true" />
          Concluir edição
        </button>
      </header>

      <div className="edit-tools" role="toolbar" aria-label="Ferramentas de edição">
        {TOOLS.map((tool) => (
          <button
            key={tool.id}
            className="tool-btn tall"
            aria-pressed={editor.tool === tool.id}
            onClick={() => editor.chooseTool(tool.id)}
          >
            {tool.icon}
            <span>{TOOL_INFO[tool.id].label}</span>
          </button>
        ))}
      </div>

      <div className="editor-body">
        <nav className="page-strip" aria-label="Páginas" ref={strip}>
          {pages.map((item, i) => (
            <button
              key={item.id}
              className="strip-item"
              aria-label={`Ir para a página ${i + 1}`}
              aria-current={item.id === page.id ? 'page' : undefined}
              onClick={() => editor.goTo(item.id)}
            >
              <span className="strip-thumb">
                <PageThumb page={item} alt="" renderThumbnail={renderThumbnail} />
              </span>
              <span className="strip-label">{i + 1}</span>
            </button>
          ))}
        </nav>

        <div className="stage-area" ref={area}>
          <div className="stage-scroll">
            {frame ? (
              <EditorStage
                key={page.id}
                editor={editor}
                page={page}
                frame={frame}
                scale={scale}
                renderPage={model.renderPage}
                onPickImage={(at) => {
                  imageTarget.current = at;
                  imageInput.current?.click();
                }}
              />
            ) : (
              <div className="stage-loading" role="status">
                Abrindo página…
              </div>
            )}
          </div>
          <div className="zoom-bar">
            <button className="icon-btn small" aria-label="Diminuir zoom" onClick={() => stepZoom(-1)}>
              −
            </button>
            <span className="zoom-value">{Math.round(scale * 100)}%</span>
            <button className="icon-btn small" aria-label="Aumentar zoom" onClick={() => stepZoom(1)}>
              +
            </button>
            <span className="zoom-divider" aria-hidden="true" />
            <button className="ghost-btn small" aria-pressed={zoom === null} onClick={() => setZoom(null)}>
              Ajustar à tela
            </button>
          </div>
        </div>

        <aside className="props-panel" aria-label="Propriedades">
          <EditorPanel
            model={model}
            onChooseImage={() => {
              imageTarget.current = null;
              imageInput.current?.click();
            }}
          />
        </aside>
      </div>
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file || !frame) return;
          try {
            const src = await imageFileToDataUrl(file);
            await placeImage(src, imageTarget.current ?? { x: frame.width / 2, y: frame.height / 2 });
          } catch {
            model.notify('Não foi possível abrir a imagem.', 'error');
          }
        }}
      />
    </div>
  );

  /** Adds an image centred on a base-frame point, sized to fit the page, and selects it. */
  async function placeImage(src: string, at: Point) {
    if (!page || !frame) return;
    const rotation = normalizeAngle(page.rotation);
    const size = displaySize(rotation, frame.width, frame.height);
    const aspect = await imageAspect(src).catch(() => 1);
    let w = size.width * 0.3;
    let h = w / aspect;
    if (h > size.height * 0.4) {
      h = size.height * 0.4;
      w = h * aspect;
    }
    const id = crypto.randomUUID();
    editor.addMarks(page, frame, [
      { id, kind: 'image', src, angle: rotation, ...boxForLocal(at.x, at.y, w, h, rotation) },
    ]);
    editor.chooseTool('select');
    editor.setSelectedMark(id);
  }
}
