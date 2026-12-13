/**
 * Flag builder renderer: combines two flags into one sticker design.
 *
 * Geometry and the "worn" effect are pure (seeded, testable); `renderDiagonalSplit`
 * paints them onto a canvas. The result has a transparent outside so the cut
 * generator follows the (possibly frayed) outline.
 */

export interface Pt { x: number; y: number }
export interface Size { w: number; h: number }

export type FlagShape = 'rect' | 'square' | 'circle';
/** '/' = split runs bottom-left → top-right, '\\' = top-left → bottom-right. */
export type SplitDirection = '/' | '\\';

export interface DiagonalSplitOptions {
  shape: FlagShape;
  direction: SplitDirection;
  worn: boolean;
  /** Seed for the worn pattern, so "Shuffle" gives a new but stable look. */
  seed: number;
}

/** Scuffs per design, independent of render size. */
const SPECK_COUNT = 1100;

/** Colour painted into cracks and scuffs. */
export const WORN_INK = '#161616';
const DEFAULT_LONG_SIDE = 2400;

export function canvasSize(shape: FlagShape, longSide = DEFAULT_LONG_SIDE): Size {
  return shape === 'rect' ? { w: longSide, h: Math.round(longSide * 0.75) } : { w: longSide, h: longSide };
}

/**
 * The two flag regions. Flag A gets the region left of the diagonal, flag B the
 * rest; together they tile the canvas exactly.
 */
export function splitPolygons(size: Size, direction: SplitDirection): [Pt[], Pt[]] {
  const { w, h } = size;
  if (direction === '/') {
    return [
      [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: 0, y: h }],
      [{ x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }],
    ];
  }
  return [
    [{ x: 0, y: 0 }, { x: w, y: h }, { x: 0, y: h }],
    [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }],
  ];
}

/** Scale a source to cover the destination, centred (CSS object-fit: cover). */
export function coverRect(src: Size, dst: Size): { x: number; y: number; w: number; h: number } {
  const k = Math.max(dst.w / src.w, dst.h / src.h);
  const w = src.w * k;
  const h = src.h * k;
  return { x: (dst.w - w) / 2, y: (dst.h - h) / 2, w, h };
}

/** Small fast seeded PRNG → [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1-D value noise in [0, 1], periodic over `period` samples. */
function periodicNoise(rand: () => number, period: number): (i: number) => number {
  const knots = Array.from({ length: period }, rand);
  return (i: number) => {
    const p = ((i % period) + period) % period;
    const i0 = Math.floor(p);
    const f = p - i0;
    const s = f * f * (3 - 2 * f);
    return knots[i0] * (1 - s) + knots[(i0 + 1) % period] * s;
  };
}

/** Points along the clean outline, roughly `step` px apart, with inward normals. */
function outlineSamples(shape: FlagShape, size: Size, step: number): { p: Pt; n: Pt }[] {
  const { w, h } = size;
  if (shape === 'circle') {
    const r = Math.min(w, h) / 2;
    const count = Math.max(16, Math.round((2 * Math.PI * r) / step));
    return Array.from({ length: count }, (_, i) => {
      const a = (i / count) * 2 * Math.PI;
      const c = Math.cos(a);
      const s = Math.sin(a);
      return { p: { x: w / 2 + r * c, y: h / 2 + r * s }, n: { x: -c, y: -s } };
    });
  }
  const sides: { from: Pt; to: Pt; n: Pt }[] = [
    { from: { x: 0, y: 0 }, to: { x: w, y: 0 }, n: { x: 0, y: 1 } },
    { from: { x: w, y: 0 }, to: { x: w, y: h }, n: { x: -1, y: 0 } },
    { from: { x: w, y: h }, to: { x: 0, y: h }, n: { x: 0, y: -1 } },
    { from: { x: 0, y: h }, to: { x: 0, y: 0 }, n: { x: 1, y: 0 } },
  ];
  return sides.flatMap(({ from, to, n }) => {
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const count = Math.max(2, Math.round(len / step));
    return Array.from({ length: count }, (_, i) => ({
      p: { x: from.x + ((to.x - from.x) * i) / count, y: from.y + ((to.y - from.y) * i) / count },
      n,
    }));
  });
}

/**
 * Outline of the printed area. Clean: the exact shape. Worn: pushed inward by
 * layered noise with occasional deeper bites, like a distressed print.
 */
export function shapeOutline(shape: FlagShape, size: Size, worn: boolean, seed: number): Pt[] {
  const unit = Math.min(size.w, size.h);
  const samples = outlineSamples(shape, size, unit / 400);
  if (!worn) {
    // Clean rect/square corners only need the 4 corners; circle needs its samples.
    return shape === 'circle' ? samples.map(s => s.p) : [
      { x: 0, y: 0 }, { x: size.w, y: 0 }, { x: size.w, y: size.h }, { x: 0, y: size.h },
    ];
  }
  const rand = mulberry32(seed);
  const n = samples.length;
  const coarse = periodicNoise(rand, 24);
  const fine = periodicNoise(rand, 160);
  const grit = periodicNoise(rand, 900);
  const base = unit * 0.012;
  const frayed = samples.map(({ p, n: nrm }, i) => {
    const t = i / n;
    const bite = Math.max(0, coarse(t * 24) - 0.62) * unit * 0.09;
    const depth = base + fine(t * 160) * unit * 0.014 + grit(t * 900) * unit * 0.008 + bite;
    const q = { x: p.x + nrm.x * depth, y: p.y + nrm.y * depth };
    if (shape === 'circle') return q;
    // Near a corner a sample is only pushed in along its own side's normal; also
    // keep it `depth` away from the other sides so corners don't poke out.
    return {
      x: Math.min(Math.max(q.x, depth), size.w - depth),
      y: Math.min(Math.max(q.y, depth), size.h - depth),
    };
  });
  return frayed;
}

export interface WornMarks {
  /** Thin crack polylines. */
  cracks: Pt[][];
  /** Scuff blobs: centre, radii, rotation. */
  specks: { x: number; y: number; rx: number; ry: number; rot: number }[];
}

/** Distance from a point to the nearest edge of the shape's bounding outline. */
function edgeDistance(shape: FlagShape, size: Size, p: Pt): number {
  if (shape === 'circle') {
    const r = Math.min(size.w, size.h) / 2;
    return r - Math.hypot(p.x - size.w / 2, p.y - size.h / 2);
  }
  return Math.min(p.x, p.y, size.w - p.x, size.h - p.y);
}

/** Cracks and scuffs, denser toward the edges. Deterministic for a seed. */
export function wornMarks(shape: FlagShape, size: Size, seed: number): WornMarks {
  // Counts and sizes depend only on the seed and the shape's proportions, so the
  // small preview and the full-size export show the same pattern, just scaled.
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const crackRand = mulberry32(seed ^ 0x85ebca6b);
  const unit = Math.min(size.w, size.h);
  const inside = (p: Pt) => edgeDistance(shape, size, p) > 0;

  const specks: WornMarks['specks'] = [];
  const target = SPECK_COUNT;
  for (let tries = 0; specks.length < target && tries < target * 12; tries++) {
    const p = { x: rand() * size.w, y: rand() * size.h };
    if (!inside(p)) continue;
    const d = edgeDistance(shape, size, p) / unit;
    if (rand() > 0.12 + 0.88 * Math.exp(-d / 0.07)) continue;
    const r = unit * (0.0012 + Math.pow(rand(), 3) * 0.009);
    specks.push({ ...p, rx: r, ry: r * (0.4 + rand() * 0.6), rot: rand() * Math.PI });
  }

  // Short hairline cracks, mostly starting near the edge.
  const cracks: Pt[][] = [];
  const crackCount = 10 + Math.floor(crackRand() * 6);
  for (let tries = 0; cracks.length < crackCount && tries < crackCount * 20; tries++) {
    let p = { x: crackRand() * size.w, y: crackRand() * size.h };
    if (!inside(p) || edgeDistance(shape, size, p) > unit * 0.18) continue;
    let angle = crackRand() * Math.PI * 2;
    const line: Pt[] = [p];
    const segments = 4 + Math.floor(crackRand() * 7);
    for (let s = 0; s < segments; s++) {
      angle += (crackRand() - 0.5) * 1.1;
      const len = unit * (0.006 + crackRand() * 0.012);
      p = { x: p.x + Math.cos(angle) * len, y: p.y + Math.sin(angle) * len };
      if (!inside(p)) break;
      line.push(p);
    }
    if (line.length > 2) cracks.push(line);
  }
  return { cracks, specks };
}

// ─── Canvas rendering ───────────────────────────────────────────────────────

function tracePolygon(ctx: CanvasRenderingContext2D, pts: readonly Pt[]): void {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

function drawFlag(ctx: CanvasRenderingContext2D, img: CanvasImageSource & Size, region: readonly Pt[], size: Size): void {
  ctx.save();
  tracePolygon(ctx, region);
  ctx.clip();
  const r = coverRect({ w: img.w, h: img.h }, size);
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  ctx.restore();
}

function drawWear(ctx: CanvasRenderingContext2D, marks: WornMarks, unit: number): void {
  ctx.save();
  ctx.fillStyle = WORN_INK;
  ctx.strokeStyle = WORN_INK;
  for (const s of marks.specks) {
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, s.rx, s.ry, s.rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.75;
  for (const line of marks.cracks) {
    ctx.lineWidth = unit * 0.0016;
    tracePolygon(ctx, line);
    ctx.stroke();
  }
  ctx.restore();
}

/** A flag image plus its intrinsic size (SVGs may report 0 natural size). */
export type FlagImage = CanvasImageSource & Size;

/** Render two flags split on a diagonal. Flag A takes the left/top region. */
export function renderDiagonalSplit(
  flagA: FlagImage,
  flagB: FlagImage,
  opts: DiagonalSplitOptions,
  longSide = DEFAULT_LONG_SIDE,
): HTMLCanvasElement {
  const size = canvasSize(opts.shape, longSide);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');

  ctx.save();
  tracePolygon(ctx, shapeOutline(opts.shape, size, opts.worn, opts.seed));
  ctx.clip();
  const [regionA, regionB] = splitPolygons(size, opts.direction);
  drawFlag(ctx, flagA, regionA, size);
  drawFlag(ctx, flagB, regionB, size);
  if (opts.worn) drawWear(ctx, wornMarks(opts.shape, size, opts.seed), Math.min(size.w, size.h));
  ctx.restore();
  return canvas;
}

/**
 * Load a flag SVG for canvas drawing. flag-icons SVGs only carry a viewBox;
 * Firefox draws such images at 0×0, so give the root explicit dimensions.
 */
export async function loadFlagImage(url: string): Promise<FlagImage> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load flag (${res.status})`);
  const svg = await res.text();
  const vb = /viewBox="\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*"/.exec(svg);
  const w = vb ? parseFloat(vb[1]) : 640;
  const h = vb ? parseFloat(vb[2]) : 480;
  const sized = /<svg[^>]*\swidth=/.test(svg) ? svg : svg.replace('<svg', `<svg width="${w}" height="${h}"`);
  const blobUrl = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode flag'));
      img.src = blobUrl;
    });
    // Fully decode before the blob URL is revoked.
    await img.decode().catch(() => undefined);
    return Object.assign(img, { w, h });
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
