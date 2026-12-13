import { describe, it, expect } from 'vitest';
import { canvasSize, coverRect, mulberry32, shapeOutline, splitPolygons, wornMarks, type Pt } from './flagComposer';

/** Shoelace area. */
const area = (pts: Pt[]) =>
  Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;

describe('canvasSize', () => {
  it('is 4:3 for rect and square otherwise', () => {
    expect(canvasSize('rect', 400)).toEqual({ w: 400, h: 300 });
    expect(canvasSize('square', 400)).toEqual({ w: 400, h: 400 });
    expect(canvasSize('circle', 400)).toEqual({ w: 400, h: 400 });
  });
});

describe('splitPolygons', () => {
  it.each(['/', '\\'] as const)('two halves tile the canvas (%s)', dir => {
    const [a, b] = splitPolygons({ w: 400, h: 300 }, dir);
    expect(area(a)).toBeCloseTo(60000);
    expect(area(b)).toBeCloseTo(60000);
  });
  it("'/' puts flag A in the top-left corner, '\\\\' in the bottom-left", () => {
    expect(splitPolygons({ w: 4, h: 3 }, '/')[0]).toContainEqual({ x: 0, y: 0 });
    expect(splitPolygons({ w: 4, h: 3 }, '/')[0]).not.toContainEqual({ x: 4, y: 3 });
    expect(splitPolygons({ w: 4, h: 3 }, '\\')[0]).toContainEqual({ x: 0, y: 3 });
    expect(splitPolygons({ w: 4, h: 3 }, '\\')[0]).not.toContainEqual({ x: 4, y: 0 });
  });
});

describe('coverRect', () => {
  it('covers the destination and stays centred', () => {
    const r = coverRect({ w: 640, h: 480 }, { w: 1000, h: 1000 });
    expect(r.h).toBeCloseTo(1000);
    expect(r.w).toBeCloseTo(1333.33, 1);
    expect(r.x).toBeCloseTo(-166.67, 1);
    expect(r.y).toBeCloseTo(0);
  });
});

describe('mulberry32', () => {
  it('is deterministic per seed and in [0,1)', () => {
    const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
    const xs = Array.from({ length: 50 }, a);
    expect(xs).toEqual(Array.from({ length: 50 }, b));
    expect(xs).not.toEqual(Array.from({ length: 50 }, c));
    expect(xs.every(x => x >= 0 && x < 1)).toBe(true);
  });
});

describe('shapeOutline', () => {
  const size = { w: 800, h: 600 };
  it('clean rect is the exact rectangle', () => {
    expect(area(shapeOutline('rect', size, false, 1))).toBeCloseTo(480000);
  });
  it('worn outline stays inside the canvas and loses a little area', () => {
    const pts = shapeOutline('rect', size, true, 7);
    expect(pts.every(p => p.x >= 0 && p.x <= 800 && p.y >= 0 && p.y <= 600)).toBe(true);
    const a = area(pts);
    expect(a).toBeLessThan(480000 * 0.98);
    expect(a).toBeGreaterThan(480000 * 0.8);
  });
  it('worn circle stays inside its clean circle', () => {
    const pts = shapeOutline('circle', { w: 600, h: 600 }, true, 3);
    expect(pts.every(p => Math.hypot(p.x - 300, p.y - 300) <= 300 + 1e-6)).toBe(true);
  });
  it('same seed, same outline; different seed, different outline', () => {
    expect(shapeOutline('square', { w: 500, h: 500 }, true, 5)).toEqual(shapeOutline('square', { w: 500, h: 500 }, true, 5));
    expect(shapeOutline('square', { w: 500, h: 500 }, true, 5)).not.toEqual(shapeOutline('square', { w: 500, h: 500 }, true, 6));
  });
});

describe('wornMarks', () => {
  it('keeps every mark inside the shape', () => {
    const m = wornMarks('circle', { w: 1000, h: 1000 }, 9);
    expect(m.specks.length).toBeGreaterThan(100);
    expect(m.cracks.length).toBeGreaterThan(0);
    const inCircle = (p: Pt) => Math.hypot(p.x - 500, p.y - 500) < 500;
    expect(m.specks.every(inCircle)).toBe(true);
    expect(m.cracks.flat().every(inCircle)).toBe(true);
  });
  it('is denser near the edges than in the middle', () => {
    const { specks } = wornMarks('square', { w: 1000, h: 1000 }, 11);
    const edge = specks.filter(s => Math.min(s.x, s.y, 1000 - s.x, 1000 - s.y) < 100).length; // 36% of area
    const middle = specks.filter(s => Math.min(s.x, s.y, 1000 - s.x, 1000 - s.y) >= 300).length; // 16% of area
    expect(edge / 0.36).toBeGreaterThan((middle / 0.16) * 2);
  });
});

describe('worn pattern is resolution independent', () => {
  it('the preview and the export draw the same marks, just scaled', () => {
    const small = wornMarks('rect', canvasSize('rect', 900), 21);
    const big = wornMarks('rect', canvasSize('rect', 2400), 21);
    const k = 2400 / 900;
    expect(big.specks).toHaveLength(small.specks.length);
    expect(big.cracks.length).toBe(small.cracks.length);
    big.specks.forEach((s, i) => {
      expect(s.x).toBeCloseTo(small.specks[i].x * k, 6);
      expect(s.rx).toBeCloseTo(small.specks[i].rx * k, 6);
    });
  });
  it('the frayed outline scales too', () => {
    const small = shapeOutline('circle', canvasSize('circle', 900), true, 4);
    const big = shapeOutline('circle', canvasSize('circle', 2400), true, 4);
    expect(big.length).toBeGreaterThan(0);
    // Sample counts depend on size, so compare the worn area ratio instead.
    const ratio = (pts: Pt[], s: number) => area(pts) / (s * s);
    expect(ratio(big, 2400)).toBeCloseTo(ratio(small, 900), 2);
  });
});
