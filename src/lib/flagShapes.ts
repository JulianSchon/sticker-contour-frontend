/**
 * Sticker outline shapes and the seeded "worn" effect for the flag builder.
 * Everything here is pure: same inputs → same geometry, at any resolution
 * (counts depend on the seed and proportions only, sizes scale with the canvas).
 */

export interface Pt { x: number; y: number }
export interface Size { w: number; h: number }

export type FlagShape = 'rect' | 'square' | 'circle' | 'heart';

/** Scuffs per design, independent of render size. */
const SPECK_COUNT = 1100;
/** Clean heart outline resolution. */
const HEART_SAMPLES = 720;

export function canvasSize(shape: FlagShape, longSide: number): Size {
  return shape === 'rect' ? { w: longSide, h: Math.round(longSide * 0.75) } : { w: longSide, h: longSide };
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

/** Smooth 1-D value noise in [0, 1], periodic over `period` knots. */
export function periodicNoise(rand: () => number, period: number): (x: number) => number {
  const knots = Array.from({ length: period }, rand);
  return (x: number) => {
    const p = ((x % period) + period) % period;
    const i0 = Math.floor(p);
    const f = p - i0;
    const s = f * f * (3 - 2 * f);
    return knots[i0] * (1 - s) + knots[(i0 + 1) % period] * s;
  };
}

/** Smooth 1-D value noise in [-1, 1] over x ∈ [0, length] (knot spacing 1). */
export function smoothNoise(rand: () => number, length: number): (x: number) => number {
  const knots = Array.from({ length: Math.ceil(length) + 2 }, () => rand() * 2 - 1);
  return (x: number) => {
    const p = Math.min(Math.max(x, 0), knots.length - 2);
    const i0 = Math.floor(p);
    const f = p - i0;
    const s = f * f * (3 - 2 * f);
    return knots[i0] * (1 - s) + knots[i0 + 1] * s;
  };
}

// ─── Polygon helpers ────────────────────────────────────────────────────────

export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Signed distance to a polygon's edge: positive inside, negative outside. */
function polygonDistance(p: Pt, poly: readonly Pt[]): number {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, distToSegment(p, poly[j], poly[i]));
  return pointInPolygon(p, poly) ? d : -d;
}

// ─── Heart ──────────────────────────────────────────────────────────────────

/** Classic parametric heart, scaled to fill the canvas. */
export function heartPolygon(size: Size, count = HEART_SAMPLES): Pt[] {
  const raw = Array.from({ length: count }, (_, i) => {
    const t = (i / count) * 2 * Math.PI;
    return {
      x: 16 * Math.sin(t) ** 3,
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
    };
  });
  const minX = Math.min(...raw.map(p => p.x));
  const maxX = Math.max(...raw.map(p => p.x));
  const minY = Math.min(...raw.map(p => p.y));
  const maxY = Math.max(...raw.map(p => p.y));
  const k = Math.min(size.w / (maxX - minX), size.h / (maxY - minY));
  const ox = (size.w - (maxX - minX) * k) / 2 - minX * k;
  const oy = (size.h - (maxY - minY) * k) / 2 - minY * k;
  return raw.map(p => ({ x: p.x * k + ox, y: p.y * k + oy }));
}

// ─── Outline ────────────────────────────────────────────────────────────────

interface Sample { p: Pt; n: Pt }

/**
 * Inward directions toward a centre. A heart is star-shaped around its middle,
 * so radial pushes can't cross each other — edge normals would, at the narrow tip.
 */
function radialSamples(poly: readonly Pt[], centre: Pt): Sample[] {
  return poly.map(p => {
    const dx = centre.x - p.x;
    const dy = centre.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return { p, n: { x: dx / len, y: dy / len } };
  });
}

/** Points along the clean outline, roughly `step` px apart, with inward normals. */
function outlineSamples(shape: FlagShape, size: Size, step: number): Sample[] {
  const { w, h } = size;
  const unit = Math.min(w, h);
  if (shape === 'heart') return radialSamples(heartPolygon(size), { x: w / 2, y: h * 0.45 });
  if (shape === 'circle') {
    const r = unit / 2;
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
    return shape === 'rect' || shape === 'square'
      ? [{ x: 0, y: 0 }, { x: size.w, y: 0 }, { x: size.w, y: size.h }, { x: 0, y: size.h }]
      : samples.map(s => s.p);
  }
  const rand = mulberry32(seed);
  const n = samples.length;
  const coarse = periodicNoise(rand, 24);
  const fine = periodicNoise(rand, 160);
  const grit = periodicNoise(rand, 900);
  const base = unit * 0.012;
  const boxed = shape === 'rect' || shape === 'square';
  return samples.map(({ p, n: nrm }, i) => {
    const t = i / n;
    const bite = Math.max(0, coarse(t * 24) - 0.62) * unit * 0.09;
    const depth = base + fine(t * 160) * unit * 0.014 + grit(t * 900) * unit * 0.008 + bite;
    const q = { x: p.x + nrm.x * depth, y: p.y + nrm.y * depth };
    if (!boxed) return q;
    // Near a corner a sample is only pushed in along its own side's normal; also
    // keep it `depth` away from the other sides so corners don't poke out.
    return {
      x: Math.min(Math.max(q.x, depth), size.w - depth),
      y: Math.min(Math.max(q.y, depth), size.h - depth),
    };
  });
}

/** Signed distance to the clean shape's edge (positive inside). */
export function shapeDistance(shape: FlagShape, size: Size): (p: Pt) => number {
  if (shape === 'circle') {
    const r = Math.min(size.w, size.h) / 2;
    return p => r - Math.hypot(p.x - size.w / 2, p.y - size.h / 2);
  }
  if (shape === 'heart') {
    const poly = heartPolygon(size, 240);
    return p => polygonDistance(p, poly);
  }
  return p => Math.min(p.x, p.y, size.w - p.x, size.h - p.y);
}

// ─── Wear ───────────────────────────────────────────────────────────────────

export interface WornMarks {
  /** Thin crack polylines. */
  cracks: Pt[][];
  /** Scuff blobs: centre, radii, rotation. */
  specks: { x: number; y: number; rx: number; ry: number; rot: number }[];
}

/** Cracks and scuffs, denser toward the edges. Deterministic for a seed. */
export function wornMarks(shape: FlagShape, size: Size, seed: number): WornMarks {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const crackRand = mulberry32(seed ^ 0x85ebca6b);
  const unit = Math.min(size.w, size.h);
  const dist = shapeDistance(shape, size);

  const specks: WornMarks['specks'] = [];
  for (let tries = 0; specks.length < SPECK_COUNT && tries < SPECK_COUNT * 12; tries++) {
    const p = { x: rand() * size.w, y: rand() * size.h };
    const d = dist(p);
    if (d <= 0) continue;
    if (rand() > 0.12 + 0.88 * Math.exp(-d / unit / 0.07)) continue;
    const r = unit * (0.0012 + Math.pow(rand(), 3) * 0.009);
    specks.push({ ...p, rx: r, ry: r * (0.4 + rand() * 0.6), rot: rand() * Math.PI });
  }

  // Short hairline cracks, mostly starting near the edge.
  const cracks: Pt[][] = [];
  const crackCount = 10 + Math.floor(crackRand() * 6);
  for (let tries = 0; cracks.length < crackCount && tries < crackCount * 20; tries++) {
    let p = { x: crackRand() * size.w, y: crackRand() * size.h };
    const d = dist(p);
    if (d <= 0 || d > unit * 0.18) continue;
    let angle = crackRand() * Math.PI * 2;
    const line: Pt[] = [p];
    const segments = 4 + Math.floor(crackRand() * 7);
    for (let s = 0; s < segments; s++) {
      angle += (crackRand() - 0.5) * 1.1;
      const len = unit * (0.006 + crackRand() * 0.012);
      p = { x: p.x + Math.cos(angle) * len, y: p.y + Math.sin(angle) * len };
      if (dist(p) <= 0) break;
      line.push(p);
    }
    if (line.length > 2) cracks.push(line);
  }
  return { cracks, specks };
}
