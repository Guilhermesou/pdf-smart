'use client';
import { useEffect, useRef, useState } from 'react';
import { SIGNATURE_INK, loadImage, trimCanvas } from '@/lib/signature';

/** Draw a signature with mouse, pen or finger. Saves a trimmed PNG after each stroke. */
export function SignaturePad({
  value,
  onChange,
}: {
  value?: string;
  onChange: (png: string | undefined) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  const empty = useRef(!value);
  const [blank, setBlank] = useState(!value);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const ratio = globalThis.devicePixelRatio || 1;
    const { width, height } = node.getBoundingClientRect();
    node.width = Math.round(width * ratio);
    node.height = Math.round(height * ratio);
    const ctx = node.getContext('2d')!;
    ctx.scale(ratio, ratio);
    if (value)
      void loadImage(value).then((image) => {
        const scale = Math.min((width - 24) / image.width, (height - 24) / image.height, 1);
        const w = image.width * scale,
          h = image.height * scale;
        ctx.drawImage(image, (width - w) / 2, (height - h) / 2 - 6, w, h);
      });
    // Only the stored value at mount is drawn; strokes add to the canvas directly.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  return (
    <div className="sig-pad">
      <canvas
        ref={canvas}
        aria-label="Área para desenhar a assinatura"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = point(e);
        }}
        onPointerMove={(e) => {
          const from = drawing.current;
          if (!from) return;
          const to = point(e);
          const ctx = e.currentTarget.getContext('2d')!;
          ctx.strokeStyle = SIGNATURE_INK;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.stroke();
          drawing.current = to;
          if (empty.current) {
            empty.current = false;
            setBlank(false);
          }
        }}
        onPointerUp={(e) => {
          drawing.current = null;
          if (!empty.current) onChange(trimCanvas(e.currentTarget) ?? undefined);
        }}
      />
      <span className="sig-baseline" aria-hidden="true" />
      {blank && <span className="sig-placeholder">Assine aqui</span>}
      <button
        className="link-btn sig-clear"
        onClick={() => {
          const node = canvas.current;
          if (node) node.getContext('2d')!.clearRect(0, 0, node.width, node.height);
          empty.current = true;
          setBlank(true);
          onChange(undefined);
        }}
      >
        Limpar
      </button>
    </div>
  );
}
