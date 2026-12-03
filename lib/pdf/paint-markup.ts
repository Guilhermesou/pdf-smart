/** Paints page markup onto a rendered page canvas, for exports made of images. */
import {
  FIRST_BASELINE,
  HIGHLIGHT_OPACITY,
  LINE_HEIGHT,
  TEXT_PADDING,
  displayMatrix,
  displaySize,
  fontFamilies,
  isFilled,
  localFrame,
  markPath,
  multiply,
  textLines,
  type Markup,
  type Matrix,
} from './markup';

const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(src: string) {
  let image = images.get(src);
  if (!image) {
    image = new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Imagem indisponível.'));
      element.src = src;
    });
    images.set(src, image);
    // Keep the cache small; signatures repeat, photos rarely do.
    if (images.size > 24) images.delete(images.keys().next().value!);
  }
  return image;
}

/**
 * `canvas` shows the page with `rotation` applied, at any resolution. The markup
 * is drawn in its base frame through the same rotation.
 */
export async function paintMarkup(
  canvas: HTMLCanvasElement,
  markup: Markup,
  rotation: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !markup.items.length) return;
  const shown = displaySize(rotation, markup.width, markup.height);
  const scale = canvas.width / shown.width;
  const base = multiply(
    [scale, 0, 0, scale, 0, 0],
    displayMatrix(rotation, markup.width, markup.height),
  );
  const set = (m: Matrix) => ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  ctx.save();
  try {
    for (const mark of markup.items) {
      if (mark.kind === 'text') {
        const local = localFrame(mark);
        set(multiply(base, local.matrix));
        ctx.fillStyle = mark.color;
        ctx.textBaseline = 'alphabetic';
        ctx.font = `${mark.italic ? 'italic ' : ''}${mark.bold ? '700 ' : '400 '}${mark.size}px ${fontFamilies[mark.font]}`;
        textLines(mark.text).forEach((line, i) =>
          ctx.fillText(
            line,
            TEXT_PADDING,
            TEXT_PADDING + mark.size * FIRST_BASELINE + i * mark.size * LINE_HEIGHT,
          ),
        );
        continue;
      }
      if (mark.kind === 'image' || mark.kind === 'signature') {
        const image = await loadImage(mark.src).catch(() => null);
        if (!image) continue;
        const local = localFrame(mark);
        set(multiply(base, local.matrix));
        ctx.drawImage(image, 0, 0, local.width, local.height);
        continue;
      }
      const path = new Path2D(markPath(mark));
      set(base);
      if (isFilled(mark)) {
        ctx.globalAlpha = mark.kind === 'highlight' ? HIGHLIGHT_OPACITY : 1;
        ctx.globalCompositeOperation = mark.kind === 'highlight' ? 'multiply' : 'source-over';
        ctx.fillStyle = mark.kind === 'redact' ? '#000' : mark.color;
        ctx.fill(path);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      } else if (mark.kind === 'ink' || mark.kind === 'shape') {
        ctx.strokeStyle = mark.color;
        ctx.lineWidth = mark.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke(path);
      }
    }
  } finally {
    ctx.restore();
  }
}
