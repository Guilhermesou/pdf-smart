'use client';
import { useEffect, useRef, useState } from 'react';
import type { PageItem } from '@/lib/pdf/types';
import { MarkupLayer } from './markup-layer';

type RenderThumbnail = (
  page: PageItem,
) => Promise<{ thumb: string; ink: number; interiorInk?: number }>;

/**
 * The page's picture with its rotation and markup. Rendering starts once the
 * sheet is near the viewport, so long documents don't render every page at once.
 */
export function PageThumb({
  page,
  alt,
  renderThumbnail,
}: {
  page: PageItem;
  alt: string;
  renderThumbnail: RenderThumbnail;
}) {
  const [thumb, setThumb] = useState(page.thumb);
  const [visible, setVisible] = useState(false);
  const holder = useRef<HTMLSpanElement>(null);
  const current = page.thumb || thumb;
  const loading = !current && !!page.source;

  useEffect(() => {
    const node = holder.current;
    if (!node || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
      },
      { rootMargin: '400px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (current || !page.source || !visible) return;
    let active = true;
    void renderThumbnail(page)
      .then((result) => {
        if (!active) return;
        // Later renders of this item reuse the picture without asking again.
        page.thumb = result.thumb;
        if (page.ink < 0) page.ink = result.ink;
        if (result.interiorInk !== undefined) page.interiorInk ??= result.interiorInk;
        setThumb(result.thumb);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [current, page, renderThumbnail, visible]);

  const turned = page.rotation % 180 !== 0;
  return (
    <span
      ref={holder}
      className="sheet"
      data-turned={turned || undefined}
      data-loading={loading || undefined}
      style={page.rotation ? { transform: `rotate(${page.rotation}deg)` } : undefined}
    >
      {current ? (
        <img src={current} alt={alt} draggable={false} />
      ) : (
        <span className="sheet-blank" role="img" aria-label={alt} />
      )}
      {page.markup && <MarkupLayer markup={page.markup} />}
    </span>
  );
}
