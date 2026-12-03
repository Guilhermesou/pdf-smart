import {
  LINE_HEIGHT,
  TEXT_PADDING,
  fontFamilies,
  textLines,
  type TextMark,
} from './pdf/markup';

let context: CanvasRenderingContext2D | null = null;

/** Upright size of a text box, in points, from its lines and font. */
export function measureText(
  mark: Pick<TextMark, 'text' | 'font' | 'size' | 'bold' | 'italic'>,
) {
  context ??= document.createElement('canvas').getContext('2d');
  const lines = textLines(mark.text);
  let widest = mark.size * 0.6;
  if (context) {
    context.font = `${mark.italic ? 'italic ' : ''}${mark.bold ? '700 ' : '400 '}${mark.size}px ${fontFamilies[mark.font]}`;
    for (const line of lines) widest = Math.max(widest, context.measureText(line).width);
  }
  return {
    width: widest + TEXT_PADDING * 2 + mark.size * 0.15,
    height: lines.length * mark.size * LINE_HEIGHT + TEXT_PADDING * 2,
  };
}
