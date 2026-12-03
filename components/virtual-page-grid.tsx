'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { virtualWindow } from '@/lib/pdf/runtime';

/** Space kept above a jumped-to row, so the sticky toolbar doesn't cover it. */
const STICKY_OFFSET = 96;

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
    [view, setView] = useState({ width: 1000, top: 0, height: 800 }),
    [jump, setJump] = useState('');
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
  const columns =
      view.width < 500
        ? 2
        : Math.max(2, Math.min(6, Math.floor((view.width + 16) / 196))),
    width = (view.width - (columns - 1) * 16) / columns,
    rowHeight = Math.ceil((width - 20) * 1.26 + 130);
  const range = virtualWindow(
    items.length,
    columns,
    rowHeight,
    view.top,
    view.height,
  );
  return (
    <>
      <div className="grid-navigation">
        <span>
          {items.length
            ? `${range.start + 1}–${range.end} de ${items.length} miniaturas`
            : 'Nenhuma miniatura'}
        </span>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(jump);
            const node = container.current;
            if (node && Number.isInteger(n) && n >= 1 && n <= items.length)
              window.scrollTo({
                top:
                  node.getBoundingClientRect().top +
                  window.scrollY +
                  Math.floor((n - 1) / columns) * rowHeight -
                  STICKY_OFFSET,
                behavior: 'smooth',
              });
          }}
        >
          <Input
            aria-label="Ir à miniatura na lista atual"
            type="number"
            min={1}
            max={items.length}
            value={jump}
            onChange={(e) => setJump(e.target.value)}
            placeholder="Nº"
          />
          <button className="secondary" disabled={!items.length}>
            Ir
          </button>
        </form>
      </div>
      <div
        className={`virtual-viewport ${className}`}
        ref={container}
        role="region"
        aria-label="Páginas do documento"
      >
        <div
          style={{
            height: items.length ? range.height : 260,
            position: 'relative',
          }}
        >
          {items.length ? (
            <div
              className="page-grid virtual-grid"
              style={{
                position: 'absolute',
                top: range.offset,
                width: '100%',
                display: 'grid',
                gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`,
                gridAutoRows: rowHeight - 16,
                gap: 16,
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
    </>
  );
}
