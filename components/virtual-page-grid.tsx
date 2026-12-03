'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { virtualWindow } from '@/lib/pdf/runtime';

const MIN_COLUMN = 176;
const GAP = 16;
/** Card: 8px padding and 2px border around a 212px picture and a 32px caption. */
export const CARD_HEIGHT = 264;

/**
 * Virtualized grid that follows the page's own scroll, so the editor has a single
 * scrollbar. Only rows near the viewport are mounted.
 */
export function VirtualPageGrid<T>({
  items,
  renderItem,
  empty,
  className = '',
}: {
  items: T[];
  renderItem: (item: T, index: number) => ReactNode;
  empty: ReactNode;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null),
    [view, setView] = useState({ width: 1000, top: 0, height: 800 });
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const next = {
        width: node.clientWidth,
        // Distance scrolled past the grid's top edge; 0 while the grid is below it.
        top: Math.max(0, -node.getBoundingClientRect().top),
        height: window.innerHeight,
      };
      setView((current) =>
        current.width === next.width &&
        current.top === next.top &&
        current.height === next.height
          ? current
          : next,
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(node);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);
  // Same as repeat(auto-fill, minmax(176px, 1fr)).
  const columns = Math.max(1, Math.floor((view.width + GAP) / (MIN_COLUMN + GAP))),
    rowHeight = CARD_HEIGHT + GAP;
  const range = virtualWindow(
    items.length,
    columns,
    rowHeight,
    view.top,
    view.height,
  );
  return (
    <div
      className={`virtual-viewport ${className}`}
      ref={container}
      role="region"
      aria-label="Páginas do documento"
    >
      <div
        style={{
          height: items.length ? range.height - GAP : 260,
          position: 'relative',
        }}
      >
        {items.length ? (
          <div
            className="page-grid"
            style={{
              position: 'absolute',
              top: range.offset,
              width: '100%',
              display: 'grid',
              gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`,
              gridAutoRows: CARD_HEIGHT,
              gap: GAP,
            }}
          >
            {items
              .slice(range.start, range.end)
              .map((item, index) => renderItem(item, range.start + index))}
          </div>
        ) : (
          empty
        )}
      </div>
    </div>
  );
}
