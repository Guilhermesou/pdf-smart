/** Scan review excludes binding edges and pale bleed-through, never alters the exported page. */
export function scanRegion(
  data: Uint8ClampedArray,
  width: number,
  height: number,
) {
  let left = Math.floor(width * 0.12);
  // Extend only through a continuous colored binding strip at the left edge.
  // Ordinary dark text or a white margin cannot trigger this extension.
  for (; left < Math.floor(width * 0.25); left++) {
    let colored = 0, samples = 0;
    for (let y = Math.floor(height * 0.04); y < height * 0.96; y += 4) {
      const i = (y * width + left) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (data[i + 3] > 240 && Math.max(r, g, b) - Math.min(r, g, b) > 30 && (r + g + b) / 3 < 210) colored++;
      samples++;
    }
    if (colored / Math.max(1, samples) < 0.35) break;
  }
  const right = Math.ceil(width * 0.94),
    top = Math.floor(height * 0.04),
    bottom = Math.ceil(height * 0.96);
  const cell = Math.max(8, Math.round(width / 40));
  const cols = Math.ceil(width / cell),
    rows = Math.ceil(height / cell);
  const tiles = new Uint32Array(cols * rows);
  const minX = new Float64Array(tiles.length).fill(right),
    minY = new Float64Array(tiles.length).fill(bottom),
    maxX = new Float64Array(tiles.length).fill(left),
    maxY = new Float64Array(tiles.length).fill(top);
  const sumX = new Float64Array(tiles.length),
    sumY = new Float64Array(tiles.length),
    sumXX = new Float64Array(tiles.length),
    sumYY = new Float64Array(tiles.length),
    sumXY = new Float64Array(tiles.length);
  let count = 0;
  let paleCount = 0;
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      const i = (y * width + x) * 4,
        alpha = data[i + 3] / 255;
      const gray =
        (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) * alpha +
        255 * (1 - alpha);
      if (gray < 175) {
        const tile = Math.floor(y / cell) * cols + Math.floor(x / cell);
        tiles[tile]++;
        count++;
        minX[tile] = Math.min(minX[tile], x);
        minY[tile] = Math.min(minY[tile], y);
        maxX[tile] = Math.max(maxX[tile], x);
        maxY[tile] = Math.max(maxY[tile], y);
        sumX[tile] += x;
        sumY[tile] += y;
        sumXX[tile] += x * x;
        sumYY[tile] += y * y;
        sumXY[tile] += x * y;
      } else if (gray < 247) paleCount++;
    }
  const area = (right - left) * (bottom - top);
  // Group nearby strokes; small, distant specks must not enlarge the stamp crop.
  const visited = new Uint8Array(tiles.length),
    groups: { tiles: Set<number>; count: number }[] = [];
  for (let start = 0; start < tiles.length; start++) {
    if (!tiles[start] || visited[start]) continue;
    const group = { tiles: new Set<number>(), count: 0 },
      queue = [start];
    visited[start] = 1;
    for (let q = 0; q < queue.length; q++) {
      const index = queue[q],
        cx = index % cols,
        cy = Math.floor(index / cols);
      group.tiles.add(index);
      group.count += tiles[index];
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const x = cx + dx,
            y = cy + dy;
          if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
          const next = y * cols + x;
          if (tiles[next] && !visited[next]) {
            visited[next] = 1;
            queue.push(next);
          }
        }
    }
    groups.push(group);
  }
  // Paired compact marks aligned on the outer right margin are consistent
  // with punch holes. Require two separate marks; keep isolated signatures.
  const bounds = (group: { tiles: Set<number>; count: number }) => {
    let x0 = width, y0 = height, x1 = 0, y1 = 0;
    for (const tile of group.tiles) {
      x0 = Math.min(x0, minX[tile]); y0 = Math.min(y0, minY[tile]);
      x1 = Math.max(x1, maxX[tile]); y1 = Math.max(y1, maxY[tile]);
    }
    return { x0, y0, x1, y1 };
  };
  const holes = groups.map(group => ({ group, ...bounds(group) })).filter(b =>
    b.x0 > width * 0.86 && b.x1 - b.x0 < width * 0.045 &&
    b.y1 - b.y0 < height * 0.035 && b.group.count / area < 0.0015 &&
    b.group.count / ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1)) > 0.3);
  const discard = (group: { tiles: Set<number>; count: number }) => {
    for (const tile of group.tiles) tiles[tile] = 0;
    count -= group.count;
    groups.splice(groups.indexOf(group), 1);
  };
  for (const hole of holes) {
    if (!holes.some(other => other !== hole && Math.abs(other.x0 - hole.x0) < width * 0.025 && Math.abs(other.y0 - hole.y0) > height * 0.12)) continue;
    discard(hole.group);
  }
  // A tilted or shadowed binding leaves a long, thin edge line just past the
  // detected strip. Only drop it when a binding strip was actually found.
  if (left > Math.floor(width * 0.12))
    for (const edge of groups.map(group => ({ group, ...bounds(group) })).filter(b =>
      b.x0 < left + width * 0.03 && b.x1 - b.x0 < width * 0.03 &&
      b.y1 - b.y0 > height * 0.15))
      discard(edge.group);
  const ink = count / area;
  groups.sort((a, b) => b.count - a.count);
  const dominant = groups[0],
    outsideInk = dominant ? (count - dominant.count) / area : 0;
  // Only isolated specks may be discarded. Additional dark writing blocks this shortcut.
  const useDominant =
    dominant &&
    dominant.count / Math.max(1, count) >= 0.9 &&
    outsideInk < 0.00025;
  let x0 = right,
    y0 = bottom,
    x1 = left,
    y1 = top;
  for (let tile = 0; tile < tiles.length; tile++) {
    if (!tiles[tile] || (useDominant && !dominant.tiles.has(tile))) continue;
    x0 = Math.min(x0, minX[tile]);
    x1 = Math.max(x1, maxX[tile]);
    y0 = Math.min(y0, minY[tile]);
    y1 = Math.max(y1, maxY[tile]);
  }
  const box = count
    ? { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
    : null;
  const boxArea = box ? (box.width * box.height) / area : 0;
  let sx = 0,
    sy = 0,
    sxx = 0,
    syy = 0,
    sxy = 0,
    n = 0;
  for (let tile = 0; tile < tiles.length; tile++) {
    if (!tiles[tile] || (useDominant && !dominant.tiles.has(tile))) continue;
    n += tiles[tile];
    sx += sumX[tile];
    sy += sumY[tile];
    sxx += sumXX[tile];
    syy += sumYY[tile];
    sxy += sumXY[tile];
  }
  const cxx = n ? sxx / n - (sx / n) ** 2 : 0,
    cyy = n ? syy / n - (sy / n) ** 2 : 0,
    cxy = n ? sxy / n - (sx / n) * (sy / n) : 0;
  const axis = n ? (0.5 * Math.atan2(2 * cxy, cxx - cyy) * 180) / Math.PI : 0;
  // Ratio of the principal spreads: ~1 for a round seal, well above 2 for a
  // single stamped line such as “EM BRANCO” or a signature stroke.
  const spread = Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy ** 2),
    major = (cxx + cyy) / 2 + spread,
    minor = (cxx + cyy) / 2 - spread;
  const elongation = minor > 0 ? Math.sqrt(major / minor) : Infinity;
  // A stamp-sized, roughly circular mark (protocol/folio seal) is page content.
  const roundSeal =
    !!box &&
    elongation < 1.5 &&
    Math.min(box.width, box.height) >= width * 0.1 &&
    box.width / box.height > 0.75 &&
    box.width / box.height < 1.33;
  return {
    ink,
    box,
    boxArea,
    paleInk: paleCount / area,
    outsideInk,
    axis,
    elongation,
    roundSeal,
  };
}
export function scanNeedsReview(
  nativeText: string,
  ink: number,
  boxArea: number,
  inspectExtractedText = false,
) {
  return (inspectExtractedText || !nativeText.trim()) && ink < 0.012 && boxArea < 0.2;
}

/** OCR of an isolated stamp crop reads as “EM BRANCO”; a worn stamp may lose “EM”. */
export function hasBlankStamp(text: string) {
  return /B\s*R\s*[AÁÀÂÃ]\s*N\s*C\s*[O0Ó]\b/i.test(text);
}
export function looksLikeBleedThrough(
  review: boolean,
  ink: number,
  paleInk: number,
) {
  return review && paleInk > Math.max(0.004, ink * 2.5);
}

export async function recognizeScanStamp(
  worker: {
    setParameters?: (parameters: {
      tessedit_pageseg_mode: import('tesseract.js').PSM;
    }) => Promise<unknown>;
    recognize: (
      canvas: HTMLCanvasElement,
    ) => Promise<{ data: { text: string; confidence: number } }>;
  },
  canvas: HTMLCanvasElement,
  create: (width: number, height: number) => HTMLCanvasElement,
  nativeText: string,
  cancelled: () => boolean,
  inspectExtractedText = false,
) {
  const ctx = canvas.getContext('2d')!;
  const scan = scanRegion(
    ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    canvas.width,
    canvas.height,
  );
  const review = scanNeedsReview(nativeText, scan.ink, scan.boxArea, inspectExtractedText);
  let target = canvas;
  if (review && scan.box) {
    const b = scan.box;
    target = create(b.width + 60, b.height + 60);
    const out = target.getContext('2d')!;
    out.fillStyle = 'white';
    out.fillRect(0, 0, target.width, target.height);
    out.drawImage(
      canvas,
      b.x,
      b.y,
      b.width,
      b.height,
      30,
      30,
      b.width,
      b.height,
    );
    const pixels = out.getImageData(0, 0, target.width, target.height);
    for (let k = 0; k < pixels.data.length; k += 4) {
      const gray =
        pixels.data[k] * 0.299 +
        pixels.data[k + 1] * 0.587 +
        pixels.data[k + 2] * 0.114;
      const v = gray < 220 ? gray : 255;
      pixels.data[k] = pixels.data[k + 1] = pixels.data[k + 2] = v;
    }
    out.putImageData(pixels, 0, 0);
  }
  try {
    if (review && target !== canvas)
      await worker.setParameters?.({
        tessedit_pageseg_mode: '7' as import('tesseract.js').PSM,
      });
    let { data } = await worker.recognize(target);
    if (review && !hasBlankStamp(data.text))
      for (const angle of [
        -scan.axis,
        180 - scan.axis,
        -60,
        60,
        -90,
        90,
        180,
      ]) {
        if (cancelled()) break;
        const r = (angle * Math.PI) / 180,
          rotated = create(
            Math.ceil(
              Math.abs(target.width * Math.cos(r)) +
                Math.abs(target.height * Math.sin(r)),
            ) + 40,
            Math.ceil(
              Math.abs(target.width * Math.sin(r)) +
                Math.abs(target.height * Math.cos(r)),
            ) + 40,
          );
        const out = rotated.getContext('2d')!;
        out.fillStyle = 'white';
        out.fillRect(0, 0, rotated.width, rotated.height);
        out.translate(rotated.width / 2, rotated.height / 2);
        out.rotate(r);
        out.drawImage(target, -target.width / 2, -target.height / 2);
        let attempt;
        try {
          attempt = await worker.recognize(rotated);
        } finally {
          rotated.width = 0;
        }
        if (
          attempt.data.confidence > data.confidence &&
          attempt.data.text.trim()
        )
          data = attempt.data;
        if (hasBlankStamp(attempt.data.text)) {
          data = attempt.data;
          break;
        }
      }
    return { data, review, scan };
  } finally {
    if (target !== canvas) {
      target.width = 0;
      await worker.setParameters?.({
        tessedit_pageseg_mode: '11' as import('tesseract.js').PSM,
      });
    }
  }
}
