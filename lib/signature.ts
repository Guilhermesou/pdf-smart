/** The user's visual signature: drawn, typed in a script font or an image. Stored only on this device. */

export type SignatureTab = 'draw' | 'type' | 'image';
export type SignatureSettings = {
  tab: SignatureTab;
  name: string;
  style: number;
  /** Trimmed PNG of the drawn signature. */
  drawn?: string;
  /** PNG or JPEG chosen by the user. */
  image?: string;
};

export const SIGNATURE_INK = '#1f3a8a';
export const SIGNATURE_FONTS = [
  { family: 'Caveat', weight: 600, preview: 30 },
  { family: 'Dancing Script', weight: 600, preview: 26 },
  { family: 'Great Vibes', weight: 400, preview: 28 },
];

const STORAGE_KEY = 'pdfsmart.signature.v1';

export function loadSignatureSettings(): SignatureSettings {
  const fallback: SignatureSettings = { tab: 'type', name: '', style: 0 };
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object') return fallback;
    return {
      tab: ['draw', 'type', 'image'].includes(saved.tab) ? saved.tab : 'type',
      name: typeof saved.name === 'string' ? saved.name.slice(0, 80) : '',
      style: Number.isInteger(saved.style) ? Math.min(2, Math.max(0, saved.style)) : 0,
      drawn: typeof saved.drawn === 'string' && saved.drawn.startsWith('data:image/') ? saved.drawn : undefined,
      image: typeof saved.image === 'string' && saved.image.startsWith('data:image/') ? saved.image : undefined,
    };
  } catch {
    return fallback;
  }
}

export function saveSignatureSettings(settings: SignatureSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage full or disabled: the signature still works for this session.
  }
}

/** Crops a canvas to its ink, with a small margin. Null when it's empty. */
export function trimCanvas(canvas: HTMLCanvasElement, margin = 6): string | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width,
    minY = height,
    maxX = -1,
    maxY = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  if (maxX < 0) return null;
  minX = Math.max(0, minX - margin);
  minY = Math.max(0, minY - margin);
  maxX = Math.min(width - 1, maxX + margin);
  maxY = Math.min(height - 1, maxY + margin);
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d')!.drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

/** Renders a typed name in one of the script fonts as a transparent PNG. */
export async function typedSignature(name: string, style: number): Promise<string | null> {
  const text = name.trim();
  if (!text) return null;
  const font = SIGNATURE_FONTS[style] ?? SIGNATURE_FONTS[0];
  const css = `${font.weight} 96px '${font.family}'`;
  try {
    await document.fonts.load(css, text);
  } catch {
    // Falls back to the browser's cursive font.
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = `${css}, cursive`;
  const width = Math.ceil(ctx.measureText(text).width) + 80;
  canvas.width = Math.min(2400, width);
  canvas.height = 180;
  ctx.font = `${css}, cursive`;
  ctx.fillStyle = SIGNATURE_INK;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 40, 92, canvas.width - 80);
  return trimCanvas(canvas);
}

/** Reads an image file as a data URL, scaled down to at most `maxWidth` pixels. */
export async function imageFileToDataUrl(file: File, maxWidth = 1400): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = Math.min(1, maxWidth / image.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = file.type === 'image/png' || file.type === 'image/webp';
    return png ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Não foi possível abrir a imagem.'));
    image.src = src;
  });
}

/** Width divided by height of an image. */
export async function imageAspect(src: string) {
  const image = await loadImage(src);
  return image.naturalWidth / Math.max(1, image.naturalHeight);
}

export const today = () =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
