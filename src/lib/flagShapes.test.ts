import { describe, it, expect } from 'vitest';
import { canvasSize, heartPolygon, mulberry32, pointInPolygon, shapeDistance, shapeOutline, wornMarks, type Pt } from './flagShapes';

/** Shoelace area. */
const area = (pts: Pt[]): number =>
  Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;

describe('canvasSize', () => {
  it('is 4:3 for rect and square otherwise', () => {
    expect(canvasSize('rect', 400)).toEqual({ w: 400, h: 300 });
    expect(canvasSize('square', 400)).toEqual({ w: 400, h: 400 });
    expect(canvasSize('circle', 400)).toEqual({ w: 400, h: 400 });
    expect(canvasSize('heart', 400)).toEqual({ w: 400, h: 400 });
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

describe('heartPolygon', () => {
  const size = { w: 1000, h: 1000 };
  const heart = heartPolygon(size);
  it('fills the canvas on at least one axis and stays inside', () => {
    const xs = heart.map(p => p.x), ys = heart.map(p => p.y);
    expect(heart.every(p => p.x >= -1e-6 && p.x <= 1000 + 1e-6 && p.y >= -1e-6 && p.y <= 1000 + 1e-6)).toBe(true);
    expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeCloseTo(1000, 0);
  });
  it('has the tip at the bottom and the lobes on top', () => {
    const ys = heart.map(p => p.y);
    const top = Math.min(...ys), bottom = Math.max(...ys), hgt = bottom - top;
    expect(pointInPolygon({ x: 500, y: bottom - hgt * 0.05 }, heart)).toBe(true);  // just above the tip
    expect(pointInPolygon({ x: 150, y: bottom - hgt * 0.05 }, heart)).toBe(false); // beside the tip
    expect(pointInPolygon({ x: 280, y: top + hgt * 0.2 }, heart)).toBe(true);     // left lobe
    expect(pointInPolygon({ x: 500, y: top + hgt * 0.05 }, heart)).toBe(false);   // notch between lobes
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
  it('worn heart stays inside the clean heart', () => {
    const s = { w: 600, h: 600 };
    const clean = heartPolygon(s);
    const worn = shapeOutline('heart', s, true, 5);
    const inside = worn.filter(p => pointInPolygon(p, clean)).length;
    expect(inside / worn.length).toBeGreaterThan(0.97); // the cusp may wobble
    expect(area(worn)).toBeLessThan(area(clean));
  });
  it('same seed, same outline; different seed, different outline', () => {
    expect(shapeOutline('square', { w: 500, h: 500 }, true, 5)).toEqual(shapeOutline('square', { w: 500, h: 500 }, true, 5));
    expect(shapeOutline('square', { w: 500, h: 500 }, true, 5)).not.toEqual(shapeOutline('square', { w: 500, h: 500 }, true, 6));
  });
});

describe('shapeDistance', () => {
  it('is positive inside and negative outside a heart', () => {
    const d = shapeDistance('heart', { w: 1000, h: 1000 });
    expect(d({ x: 500, y: 500 })).toBeGreaterThan(100);
    expect(d({ x: 30, y: 970 })).toBeLessThan(0);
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
  it('keeps heart marks inside the heart', () => {
    const size = { w: 800, h: 800 };
    const heart = heartPolygon(size);
    const m = wornMarks('heart', size, 4);
    expect(m.specks.every(s => pointInPolygon(s, heart))).toBe(true);
  });
  it('is denser near the edges than in the middle', () => {
    const { specks } = wornMarks('square', { w: 1000, h: 1000 }, 11);
    const edge = specks.filter(s => Math.min(s.x, s.y, 1000 - s.x, 1000 - s.y) < 100).length;
    const middle = specks.filter(s => Math.min(s.x, s.y, 1000 - s.x, 1000 - s.y) >= 300).length;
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
});
