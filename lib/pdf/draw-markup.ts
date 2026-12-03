/** Draws page markup and the invisible OCR text layer with pdf-lib, inside the export worker. */
import {
  BlendMode,
  LineCapStyle,
  StandardFonts,
  TextRenderingMode,
  beginText,
  concatTransformationMatrix,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setCharacterSqueeze,
  setFontAndSize,
  setTextMatrix,
  setTextRenderingMode,
  showText,
  type PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib';
import {
  FIRST_BASELINE,
  HIGHLIGHT_OPACITY,
  LINE_HEIGHT,
  TEXT_PADDING,
  hexToRgb,
  isFilled,
  localFrame,
  markPath,
  multiply,
  normalizeAngle,
  overlaps,
  redactions,
  textLines,
  type Markup,
  type Matrix,
  type TextFont,
  type TextLayer,
} from './markup';

const FONT_NAMES: Record<TextFont, [StandardFonts, StandardFonts, StandardFonts, StandardFonts]> = {
  sans: [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ],
  serif: [
    StandardFonts.TimesRoman,
    StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,
    StandardFonts.TimesRomanBoldItalic,
  ],
  mono: [
    StandardFonts.Courier,
    StandardFonts.CourierBold,
    StandardFonts.CourierOblique,
    StandardFonts.CourierBoldOblique,
  ],
};

/** Embedded fonts and images, shared by every page of one export. */
export function createMarkupResources(output: PDFDocument) {
  const fonts = new Map<string, Promise<PDFFont>>();
  const images = new Map<string, Promise<PDFImage>>();
  return {
    font(name: StandardFonts) {
      let font = fonts.get(name);
      if (!font) fonts.set(name, (font = output.embedFont(name)));
      return font;
    },
    image(src: string) {
      let image = images.get(src);
      if (!image) {
        image = src.startsWith('data:image/png')
          ? output.embedPng(src)
          : output.embedJpg(src);
        images.set(src, image);
      }
      return image;
    },
  };
}
export type MarkupResources = ReturnType<typeof createMarkupResources>;

/** The page's size as PDF viewers show it with its own rotation. */
export function pageBaseSize(page: PDFPage) {
  const { width, height } = page.getCropBox();
  return normalizeAngle(page.getRotation().angle) % 180
    ? { width: height, height: width }
    : { width, height };
}

/**
 * Maps the base frame, flipped to y-up with its origin at the bottom-left corner,
 * to the page's user space, given the page's own rotation and crop box.
 */
function baseToUser(page: PDFPage, frame: { width: number; height: number }): {
  matrix: Matrix;
  width: number;
  height: number;
} {
  const rotation = normalizeAngle(page.getRotation().angle);
  const { x, y, width, height } = page.getCropBox();
  const swap = rotation % 180 !== 0;
  const W = swap ? height : width;
  const H = swap ? width : height;
  const placement: Matrix =
    rotation === 90
      ? [0, 1, -1, 0, x + width, y]
      : rotation === 180
        ? [-1, 0, 0, -1, x + width, y + height]
        : rotation === 270
          ? [0, -1, 1, 0, x, y + height]
          : [1, 0, 0, 1, x, y];
  // Markup is stored against the size it was measured with; follow the real page.
  const scale: Matrix = [W / frame.width || 1, 0, 0, H / frame.height || 1, 0, 0];
  return { matrix: multiply(placement, scale), width: frame.width, height: frame.height };
}

const color = (hex: string) => rgb(...hexToRgb(hex));

function withMatrix(page: PDFPage, matrix: Matrix, draw: () => void) {
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrix));
  try {
    draw();
  } finally {
    page.pushOperators(popGraphicsState());
  }
}

/**
 * Draws the markup in the page's base frame. Must run before the page's own
 * rotation is changed, so the frame matches what the user saw.
 */
export async function drawMarkup(
  page: PDFPage,
  markup: Markup,
  resources: MarkupResources,
  { skipRedactions = false } = {},
) {
  const base = baseToUser(page, markup);
  // y-up base frame → user space; SVG paths flip y themselves when drawn at y = height.
  for (const mark of markup.items) {
    if (mark.kind === 'redact' && skipRedactions) continue;
    if (mark.kind === 'text') {
      const [regular, bold, italic, boldItalic] = FONT_NAMES[mark.font] ?? FONT_NAMES.sans;
      const font = await resources.font(
        mark.bold && mark.italic ? boldItalic : mark.bold ? bold : mark.italic ? italic : regular,
      );
      const local = localFrame(mark);
      // local (y-down) → base (y-down) → base (y-up) → user; then flip the local box to y-up.
      const matrix = multiply(
        base.matrix,
        multiply(
          [1, 0, 0, -1, 0, base.height],
          multiply(local.matrix, [1, 0, 0, -1, 0, local.height]),
        ),
      );
      withMatrix(page, matrix, () => {
        textLines(mark.text).forEach((line, i) => {
          if (!line) return;
          page.drawText(safeText(font, line), {
            x: TEXT_PADDING,
            y:
              local.height -
              TEXT_PADDING -
              mark.size * FIRST_BASELINE -
              i * mark.size * LINE_HEIGHT,
            size: mark.size,
            font,
            color: color(mark.color),
          });
        });
      });
      continue;
    }
    if (mark.kind === 'image' || mark.kind === 'signature') {
      let image: PDFImage;
      try {
        image = await resources.image(mark.src);
      } catch {
        continue;
      }
      const local = localFrame(mark);
      const matrix = multiply(
        base.matrix,
        multiply(
          [1, 0, 0, -1, 0, base.height],
          multiply(local.matrix, [1, 0, 0, -1, 0, local.height]),
        ),
      );
      withMatrix(page, matrix, () =>
        page.drawImage(image, { x: 0, y: 0, width: local.width, height: local.height }),
      );
      continue;
    }
    const path = markPath(mark);
    if (!path) continue;
    withMatrix(page, base.matrix, () => {
      if (isFilled(mark)) {
        page.drawSvgPath(path, {
          x: 0,
          y: base.height,
          color: mark.kind === 'redact' ? rgb(0, 0, 0) : color(mark.color),
          opacity: mark.kind === 'highlight' ? HIGHLIGHT_OPACITY : 1,
          blendMode: mark.kind === 'highlight' ? BlendMode.Multiply : undefined,
        });
      } else if (mark.kind === 'ink' || mark.kind === 'shape') {
        page.drawSvgPath(path, {
          x: 0,
          y: base.height,
          borderColor: color(mark.color),
          borderWidth: mark.width,
          borderLineCap: LineCapStyle.Round,
        });
      }
    });
  }
}

/** Standard fonts encode WinAnsi only; drop characters they can't represent. */
function safeText(font: PDFFont, text: string) {
  try {
    font.encodeText(text);
    return text;
  } catch {
    return Array.from(text)
      .filter((char) => {
        try {
          font.encodeText(char);
          return true;
        } catch {
          return false;
        }
      })
      .join('');
  }
}

/**
 * Writes OCR words as invisible text, stretched to their boxes, so the page can be
 * searched, selected and copied. Words under a redaction are left out.
 */
export async function drawTextLayer(
  page: PDFPage,
  layer: TextLayer,
  frame: { width: number; height: number },
  resources: MarkupResources,
  markup?: Markup,
) {
  if (!layer.words.length) return;
  const font = await resources.font(StandardFonts.Helvetica);
  const fontKey = page.node.newFontDictionary(font.name, font.ref);
  const base = baseToUser(page, frame);
  const hidden = redactions(markup);
  const operators = [
    pushGraphicsState(),
    concatTransformationMatrix(...base.matrix),
    beginText(),
    setTextRenderingMode(TextRenderingMode.Invisible),
  ];
  for (const word of layer.words) {
    const box = {
      x: word.x * frame.width,
      y: word.y * frame.height,
      w: word.w * frame.width,
      h: word.h * frame.height,
    };
    if (box.w <= 0 || box.h <= 0) continue;
    if (hidden.some((mark) => overlaps(mark, box))) continue;
    const text = safeText(font, word.t);
    if (!text.trim()) continue;
    const size = Math.max(1, box.h * 0.9);
    const natural = font.widthOfTextAtSize(text, size);
    if (!natural) continue;
    operators.push(
      setFontAndSize(fontKey, size),
      setCharacterSqueeze((box.w / natural) * 100),
      // Baseline a little above the box bottom, in the y-up base frame.
      setTextMatrix(1, 0, 0, 1, box.x, base.height - box.y - box.h + box.h * 0.18),
      showText(font.encodeText(text)),
    );
  }
  operators.push(endText(), popGraphicsState());
  page.pushOperators(...operators);
}
