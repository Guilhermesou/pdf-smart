'use client';
import type { ReactNode } from 'react';
import {
  FIRST_BASELINE,
  HIGHLIGHT_OPACITY,
  LINE_HEIGHT,
  TEXT_PADDING,
  displayMatrix,
  displaySize,
  fontFamilies,
  localFrame,
  markPath,
  textLines,
  type Mark,
  type Markup,
} from '@/lib/pdf/markup';

export const matrixAttr = (m: readonly number[]) => `matrix(${m.join(' ')})`;

/** One mark, in base-frame coordinates. */
export function MarkShape({ mark, hidden }: { mark: Mark; hidden?: boolean }) {
  const style = hidden ? { visibility: 'hidden' as const } : undefined;
  switch (mark.kind) {
    case 'text': {
      const local = localFrame(mark);
      return (
        <g transform={matrixAttr(local.matrix)} style={style}>
          <text
            fill={mark.color}
            fontFamily={fontFamilies[mark.font]}
            fontSize={mark.size}
            fontWeight={mark.bold ? 700 : 400}
            fontStyle={mark.italic ? 'italic' : 'normal'}
            style={{ whiteSpace: 'pre' }}
          >
            {textLines(mark.text).map((line, i) => (
              <tspan
                key={i}
                x={TEXT_PADDING}
                y={TEXT_PADDING + mark.size * FIRST_BASELINE + i * mark.size * LINE_HEIGHT}
              >
                {line || ' '}
              </tspan>
            ))}
          </text>
        </g>
      );
    }
    case 'image':
    case 'signature': {
      const local = localFrame(mark);
      return (
        <g transform={matrixAttr(local.matrix)} style={style}>
          <image
            href={mark.src}
            width={local.width}
            height={local.height}
            preserveAspectRatio="none"
          />
        </g>
      );
    }
    case 'highlight':
      return (
        <path
          d={markPath(mark)}
          fill={mark.color}
          fillOpacity={HIGHLIGHT_OPACITY}
          style={{ ...style, mixBlendMode: 'multiply' }}
        />
      );
    case 'redact':
      return <path d={markPath(mark)} fill="#000" style={style} />;
    default:
      return (
        <path
          d={markPath(mark)}
          fill="none"
          stroke={mark.color}
          strokeWidth={mark.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={style}
        />
      );
  }
}

/**
 * Draws a page's markup over a picture of the page shown with `rotation`. The
 * SVG fills its positioned parent.
 */
export function MarkupLayer({
  markup,
  rotation = 0,
  className = 'markup-layer',
  children,
}: {
  markup: Markup;
  rotation?: number;
  className?: string;
  children?: ReactNode;
}) {
  const shown = displaySize(rotation, markup.width, markup.height);
  return (
    <svg
      className={className}
      viewBox={`0 0 ${shown.width} ${shown.height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g transform={matrixAttr(displayMatrix(rotation, markup.width, markup.height))}>
        {markup.items.map((mark) => (
          <MarkShape key={mark.id} mark={mark} />
        ))}
        {children}
      </g>
    </svg>
  );
}
