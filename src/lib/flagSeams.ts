/**
 * Flag builder templates: how the two flags meet.
 *
 * Every template is a seam along a base line across the canvas (diagonal,
 * vertical or horizontal). The seam is a polyline offset sideways by a
 * template-specific profile: straight, wave, lightning zig-zag, torn paper, or a
 * torn gap held together by stitches. Pure and seeded, like flagShapes.
 */
import { mulberry32, smoothNoise, type Pt, type Size } from './flagShapes.ts';

/** '/' and '\\' = diagonals, '|' = vertical, '-' = horizontal. Flag A takes the left/top side. */
export type SplitDirection = '/' | '\\' | '|' | '-';
export type FlagTemplateId = 'classic' | 'torn' | 'stitched' | 'lightning' | 'wave' | 'glitch';

export interface FlagTemplateInfo {
  id: FlagTemplateId;
  defaultDirection: SplitDirection;
  /** Uses the seed for its own shape, so "shuffle" changes it even when clean. */
  randomized: boolean;
}

export const FLAG_TEMPLATES: readonly FlagTemplateInfo[] = [
  { id: 'classic', defaultDirection: '/', randomized: false },
  { id: 'torn', defaultDirection: '/', randomized: true },
  { id: 'stitched', defaultDirection: '|', randomized: true },
  { id: 'lightning', defaultDirection: '/', randomized: true },
  { id: 'wave', defaultDirection: '|', randomized: false },
  { id: 'glitch', defaultDirection: '/', randomized: true },
];

export const SPLIT_DIRECTIONS: readonly SplitDirection[] = ['/', '\\', '|', '-'];

export interface BaseLine {
  start: Pt;
  /** Unit vector along the line. */
  d: Pt;
  /** Unit normal pointing to flag A's side. */
  n: Pt;
  /** Length, extended past the canvas on both ends. */
  len: number;
}

/** The straight line the seam follows, extended beyond the canvas. */
export function baseLine(size: Size, direction: SplitDirection): BaseLine {
  const { w, h } = size;
  // Chosen so that the left normal (dy, -dx) points to flag A's side.
  const [a, b]: [Pt, Pt] =
    direction === '/' ? [{ x: 0, y: h }, { x: w, y: 0 }]
    : direction === '\\' ? [{ x: w, y: h }, { x: 0, y: 0 }]
    : direction === '|' ? [{ x: w / 2, y: h }, { x: w / 2, y: 0 }]
    : [{ x: 0, y: h / 2 }, { x: w, y: h / 2 }];
  const raw = Math.hypot(b.x - a.x, b.y - a.y);
  const d = { x: (b.x - a.x) / raw, y: (b.y - a.y) / raw };
  const ext = Math.max(w, h) * 0.15;
  return {
    start: { x: a.x - d.x * ext, y: a.y - d.y * ext },
    d,
    n: { x: d.y, y: -d.x },
    len: raw + 2 * ext,
  };
}

export interface Seam {
  /** Edge of flag A's region. */
  a: Pt[];
  /** Edge of flag B's region (equal to `a` unless the template leaves a gap). */
  b: Pt[];
  /** Torn template: outer edge of the white paper strip under flag A. */
  paper?: Pt[];
}

type Profile = (s: number) => number;

function sampleLine(base: BaseLine, step: number, profile: Profile): Pt[] {
  const count = Math.max(2, Math.ceil(base.len / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const s = (base.len * i) / count;
    const o = profile(s);
    return { x: base.start.x + base.d.x * s + base.n.x * o, y: base.start.y + base.d.y * s + base.n.y * o };
  });
}

/** Layered noise for a torn edge, in px. `scale` = the canvas's short side. */
function tornProfile(rand: () => number, len: number, scale: number, amp: number): Profile {
  const n1 = smoothNoise(rand, len / (scale * 0.2));
  const n2 = smoothNoise(rand, len / (scale * 0.045));
  const n3 = smoothNoise(rand, len / (scale * 0.012));
  return s => scale * amp * (0.62 * n1(s / (scale * 0.2)) + 0.28 * n2(s / (scale * 0.045)) + 0.1 * n3(s / (scale * 0.012)));
}

/** Stitch gap width as a fraction of the short side. */
export const STITCH_GAP = 0.06;

export function seamLines(template: FlagTemplateId, size: Size, direction: SplitDirection, seed: number): Seam {
  const base = baseLine(size, direction);
  const u = Math.min(size.w, size.h);
  const mid = base.len / 2;
  const fine = u * 0.004;

  switch (template) {
    case 'wave': {
      const line = sampleLine(base, fine, s => u * 0.07 * Math.sin((2 * Math.PI * (s - mid)) / (u * 0.55)));
      return { a: line, b: line };
    }
    case 'lightning': {
      // Bolt: long slanted strokes alternating with short, sharp cut-backs.
      const rand = mulberry32(seed ^ 0x27d4eb2d);
      const knots: Pt[] = [];
      const at = (s: number, o: number): Pt => ({
        x: base.start.x + base.d.x * s + base.n.x * o,
        y: base.start.y + base.d.y * s + base.n.y * o,
      });
      let s = 0;
      let side = 1;
      knots.push(at(0, 0));
      for (let k = 0; s < base.len; k++) {
        const long = k % 2 === 0;
        s = Math.min(base.len, s + u * (long ? 0.17 + rand() * 0.07 : 0.03 + rand() * 0.02));
        side = -side;
        knots.push(at(s, side * u * (0.05 + rand() * 0.035)));
      }
      return { a: knots, b: knots };
    }
    case 'torn': {
      const rand = mulberry32(seed ^ 0x165667b1);
      const edge = tornProfile(rand, base.len, u, 0.045);
      const fiber = smoothNoise(rand, base.len / (u * 0.01));
      const line = sampleLine(base, fine, edge);
      // White paper strip on flag B's side, 1–2.5 % of the short side, ragged.
      const paper = sampleLine(base, fine, s => edge(s) - u * (0.016 + 0.007 * fiber(s / (u * 0.01))));
      return { a: line, b: line, paper };
    }
    case 'stitched': {
      // Two independent torn edges either side of a gap; amplitude < gap/2 so they never cross.
      const half = (u * STITCH_GAP) / 2;
      const ea = tornProfile(mulberry32(seed ^ 0x3c6ef372), base.len, u, 0.022);
      const eb = tornProfile(mulberry32(seed ^ 0xa54ff53a), base.len, u, 0.022);
      return { a: sampleLine(base, fine, s => half + ea(s)), b: sampleLine(base, fine, s => -half + eb(s)) };
    }
    default: {
      const line = sampleLine(base, base.len, () => 0);
      return { a: line, b: line };
    }
  }
}

/** Polygons for flag A and flag B: the seam edge closed far out on each side. */
export function seamRegions(seam: Seam, base: BaseLine, size: Size): [Pt[], Pt[]] {
  const far = Math.max(size.w, size.h) * 2;
  const close = (edge: Pt[], sign: number, path: Pt[] = edge): Pt[] => {
    const last = edge[edge.length - 1];
    const first = edge[0];
    return [
      ...path,
      { x: last.x + base.n.x * far * sign, y: last.y + base.n.y * far * sign },
      { x: first.x + base.n.x * far * sign, y: first.y + base.n.y * far * sign },
    ];
  };
  return [close(seam.a, 1), close(seam.b, -1)];
}

/** Region filled white under flag A for the torn-paper template. */
export function paperRegion(seam: Seam, base: BaseLine, size: Size): Pt[] | null {
  if (!seam.paper) return null;
  return seamRegions({ a: seam.paper, b: seam.paper }, base, size)[0];
}

export interface Stitch { from: Pt; to: Pt }

/** Cross stitches over the stitched template's gap, inside the canvas. */
export function stitchMarks(size: Size, direction: SplitDirection): Stitch[] {
  const base = baseLine(size, direction);
  const u = Math.min(size.w, size.h);
  const spacing = u * 0.16;
  const along = u * 0.035;
  const across = (u * STITCH_GAP) / 2 + u * 0.05;
  const margin = u * 0.08;
  const stitches: Stitch[] = [];
  const mid = base.len / 2;
  for (let k = -Math.floor(mid / spacing); mid + k * spacing <= base.len; k++) {
    const s = mid + k * spacing;
    const c = { x: base.start.x + base.d.x * s, y: base.start.y + base.d.y * s };
    if (c.x < margin || c.y < margin || c.x > size.w - margin || c.y > size.h - margin) continue;
    const at = (da: number, dn: number): Pt => ({
      x: c.x + base.d.x * da + base.n.x * dn,
      y: c.y + base.d.y * da + base.n.y * dn,
    });
    stitches.push({ from: at(-along, across), to: at(along, -across) });
    stitches.push({ from: at(along, across), to: at(-along, -across) });
  }
  return stitches;
}

export interface GlitchFx {
  /** Horizontal slices shifted sideways. */
  shifts: { y: number; h: number; dx: number }[];
  /** Thin RGB-tinted bars. */
  bars: { y: number; h: number; color: string }[];
}

export function glitchFx(size: Size, seed: number): GlitchFx {
  const rand = mulberry32(seed ^ 0x61c88647);
  const u = Math.min(size.w, size.h);
  const shifts = Array.from({ length: 9 }, () => ({
    y: rand() * size.h,
    h: u * (0.012 + rand() * 0.06),
    dx: u * (rand() - 0.5) * 0.14,
  }));
  const colors = ['rgba(0,255,255,0.45)', 'rgba(255,0,200,0.45)', 'rgba(255,255,255,0.5)'];
  const bars = Array.from({ length: 6 }, (_, i) => ({
    y: rand() * size.h,
    h: u * (0.004 + rand() * 0.012),
    color: colors[i % colors.length],
  }));
  return { shifts, bars };
}
