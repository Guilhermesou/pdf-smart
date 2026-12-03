import { PDFDocument, degrees, StandardFonts, rgb, type PDFPage } from 'pdf-lib';
import { isExportRequest, type WorkerResponse } from './worker-protocol';
import {
  createMarkupResources,
  drawMarkup,
  drawTextLayer,
  pageBaseSize,
} from './draw-markup';
import type { ExportPageRef } from './runtime';
const scope = self as unknown as {
  onmessage: (event: MessageEvent<unknown>) => void;
  postMessage: (data: WorkerResponse, transfer?: Transferable[]) => void;
};
type PageRef = ExportPageRef;
let retained: { id: string; doc: PDFDocument } | undefined;
scope.onmessage = async (e) => {
  try {
    if (!isExportRequest(e.data))
      throw new Error('Pedido de exportação inválido.');
    const { sources, pages, reuseSource } = e.data;
    if (!pages.length) throw new Error('Nenhuma página para exportar.');
    const output = await PDFDocument.create(),
      ordered: PDFPage[] = [];
    const resources = createMarkupResources(output);
    /** Markup and OCR text go on in the page's own frame, before the editor's rotation. */
    const decorate = async (target: PDFPage, page: PageRef, flattened: boolean) => {
      if (page.markup?.items.length)
        await drawMarkup(target, page.markup, resources, {
          skipRedactions: flattened,
        });
      if (page.textLayer?.words.length)
        await drawTextLayer(
          target,
          page.textLayer,
          pageBaseSize(target),
          resources,
          page.markup,
        );
    };
    const groups = new Map<string, { position: number; page: PageRef }[]>();
    let completed = 0;
    for (const [position, page] of pages.entries()) {
      if (page.raster) {
        // Redacted pages arrive flattened, so the hidden text is really gone.
        const image = await output.embedJpg(page.raster.jpeg);
        const flat = output.addPage([page.raster.width, page.raster.height]);
        flat.drawImage(image, {
          x: 0,
          y: 0,
          width: page.raster.width,
          height: page.raster.height,
        });
        await decorate(flat, page, true);
        flat.setRotation(degrees(page.rotation));
        ordered[position] = flat;
        output.removePage(output.getPageCount() - 1);
        completed++;
      } else if (page.source) {
        const group = groups.get(page.source) || [];
        group.push({ position, page });
        groups.set(page.source, group);
      } else {
        const blank = output.addPage([595.28, 841.89]);
        await decorate(blank, page, false);
        blank.setRotation(degrees(page.rotation));
        ordered[position] = blank;
        output.removePage(output.getPageCount() - 1);
        completed++;
      }
    }
    for (const [id, group] of groups) {
      scope.postMessage({
        type: 'progress',
        progress: { phase: 'loading', completed, total: pages.length },
      });
      const source = sources[id];
      if (!source) throw new Error('Arquivo de origem indisponível.');
      // Blob bytes are read here, away from the UI. Only one source is parsed at a time.
      const previous =
        reuseSource && retained?.id === id ? retained.doc : undefined;
      retained = undefined;
      const doc =
        previous ??
        (await PDFDocument.load(
          source instanceof Uint8Array ? source : await source.arrayBuffer(),
          { ignoreEncryption: true, parseSpeed: Infinity },
        ));
      if (reuseSource) retained = { id, doc };
      // One copier per source preserves shared fonts/images instead of duplicating them per page.
      const copied = await output.copyPages(
        doc,
        group.map((x) => x.page.index),
      );
      for (let i = 0; i < group.length; i++) {
        const { position, page } = group[i],
          copy = copied[i];
        await decorate(copy, page, false);
        copy.setRotation(degrees(copy.getRotation().angle + page.rotation));
        ordered[position] = copy;
        completed++;
        if (completed % 16 === 0)
          scope.postMessage({
            type: 'progress',
            progress: { phase: 'copying', completed, total: pages.length },
          });
      }
      delete sources[id];
    }
    for (const page of ordered) output.addPage(page);
    if (e.data.normalizeA4) {
      const A4_W = 595.28;
      const A4_H = 841.89;
      for (const page of ordered) {
        const { width, height } = page.getSize();
        const isLandscape = width > height;
        const targetW = isLandscape ? A4_H : A4_W;
        const targetH = isLandscape ? A4_W : A4_H;
        if (Math.abs(width - targetW) > 2 || Math.abs(height - targetH) > 2) {
          const scaleX = targetW / width;
          const scaleY = targetH / height;
          page.scale(scaleX, scaleY);
          page.setSize(targetW, targetH);
        }
      }
    }
    if (e.data.watermark?.enabled && e.data.watermark.text?.trim()) {
      const {
        text,
        opacity = 0.18,
        fontSize = 48,
        color = 'gray',
      } = e.data.watermark;
      const watermarkFont = await output.embedFont(StandardFonts.HelveticaBold);
      const watermarkColor =
        color === 'red' ? rgb(0.85, 0.15, 0.15) : rgb(0.4, 0.4, 0.4);

      for (const page of ordered) {
        const { width, height } = page.getSize();
        const textWidth = watermarkFont.widthOfTextAtSize(text, fontSize);
        const textHeight = watermarkFont.heightAtSize(fontSize);
        const rad = (45 * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const xOffset = (textWidth * cos - textHeight * sin) / 2;
        const yOffset = (textWidth * sin + textHeight * cos) / 2;
        const x = width / 2 - xOffset;
        const y = height / 2 - yOffset;

        page.drawText(text, {
          x,
          y,
          size: fontSize,
          font: watermarkFont,
          color: watermarkColor,
          opacity,
          rotate: degrees(45),
        });
      }
    }
    if (e.data.numbering?.enabled) {
      const {
        format = 'fls',
        prefix = 'Fls. ',
        startAt = 1,
        position = 'top-right',
        fontSize = 10,
      } = e.data.numbering;
      const font = await output.embedFont(StandardFonts.Helvetica);
      const total = ordered.length;
      for (let i = 0; i < ordered.length; i++) {
        const page = ordered[i];
        const n = startAt + i;
        const text =
          format === 'fls'
            ? `${prefix}${n}`
            : format === 'page_of_total'
              ? `Pág. ${n} de ${total}`
              : `${n}`;
        const textWidth = font.widthOfTextAtSize(text, fontSize);
        const { width, height } = page.getSize();
        let x = width - textWidth - 28;
        let y = height - 28;
        if (position === 'bottom-right') {
          y = 20;
        } else if (position === 'bottom-center') {
          x = (width - textWidth) / 2;
          y = 20;
        }
        page.drawText(text, {
          x,
          y,
          size: fontSize,
          font,
          color: rgb(0.2, 0.2, 0.2),
        });
      }
    }
    scope.postMessage({
      type: 'progress',
      progress: {
        phase: 'saving',
        completed: pages.length,
        total: pages.length,
      },
    });
    const bytes = await output.save({
      useObjectStreams: false,
      objectsPerTick: Infinity,
    });
    ordered.length = 0;
    groups.clear();
    scope.postMessage({ type: 'result', bytes }, [bytes.buffer as ArrayBuffer]);
  } catch (e) {
    retained = undefined;
    scope.postMessage({
      type: 'error',
      // Keep the DOMException name (e.g. NotFoundError) so the caller can recover.
      error:
        e instanceof Error
          ? e.name && e.name !== 'Error'
            ? `${e.name}: ${e.message}`
            : e.message
          : 'Falha na exportação',
    });
  }
};
