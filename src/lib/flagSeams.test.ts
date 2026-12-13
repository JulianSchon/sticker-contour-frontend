import { describe, it, expect } from 'vitest';
import { canvasSize, pointInPolygon, type Pt } from './flagShapes';
import {
  FLAG_TEMPLATES, SPLIT_DIRECTIONS, STITCH_GAP, baseLine, glitchFx, paperRegion, seamLines, seamRegions, stitchMarks,
} from './flagSeams';

const size = canvasSize('rect', 800); // 800×600
const grid: Pt[] = [];
for (let x = 5; x < size.w; x += 20) for (let y = 5; y < size.h; y += 20) grid.push({ x, y });

describe('baseLine', () => {
  it.each([
    ['/', { x: 50, y: 50 }],
    ['\\', { x: 50, y: 550 }],
    ['|', { x: 50, y: 300 }],
    ['-', { x: 400, y: 50 }],
  ] as const)("flag A's side for %s contains %o", (dir, aPoint) => {
    const [ra] = seamRegions(seamLines('classic', size, dir, 1), baseLine(size, dir), size);
    expect(pointInPolygon(aPoint, ra)).toBe(true);
  });
  it('extends past the canvas on both ends', () => {
    const b = baseLine(size, '/');
    const end = { x: b.start.x + b.d.x * b.len, y: b.start.y + b.d.y * b.len };
    expect(b.start.x).toBeLessThan(0);
    expect(end.x).toBeGreaterThan(size.w);
  });
});

describe('seamRegions', () => {
  const gapless = FLAG_TEMPLATES.filter(t => t.id !== 'stitched');
  it.each(gapless.flatMap(t => SPLIT_DIRECTIONS.map(d => [t.id, d] as const)))(
    '%s %s: every point belongs to exactly one flag', (tpl, dir) => {
      const [ra, rb] = seamRegions(seamLines(tpl, size, dir, 3), baseLine(size, dir), size);
      const bad = grid.filter(p => pointInPolygon(p, ra) === pointInPolygon(p, rb));
      // Points exactly on a jagged seam can land on either side; allow a hair.
      expect(bad.length).toBeLessThanOrEqual(2);
    },
  );

  it('stitched leaves a gap (in neither region) that never closes', () => {
    const dir = '|';
    const seam = seamLines('stitched', size, dir, 8);
    const [ra, rb] = seamRegions(seam, baseLine(size, dir), size);
    const neither = grid.filter(p => !pointInPolygon(p, ra) && !pointInPolygon(p, rb)).length;
    expect(grid.filter(p => pointInPolygon(p, ra) && pointInPolygon(p, rb))).toHaveLength(0);
    expect(neither / grid.length).toBeGreaterThan(0.02);
    // Edge A is always on A's side of edge B (same sample index along the line).
    const n = baseLine(size, dir).n;
    seam.a.forEach((p, i) => {
      const q = seam.b[i];
      expect((p.x - q.x) * n.x + (p.y - q.y) * n.y).toBeGreaterThan(Math.min(size.w, size.h) * STITCH_GAP * 0.2);
    });
  });

  it('torn adds a paper strip on the far side of the tear', () => {
    const dir = '/';
    const base = baseLine(size, dir);
    const seam = seamLines('torn', size, dir, 2);
    const paper = paperRegion(seam, base, size)!;
    const [ra] = seamRegions(seam, base, size);
    const onlyPaper = grid.filter(p => pointInPolygon(p, paper) && !pointInPolygon(p, ra)).length;
    expect(onlyPaper).toBeGreaterThan(0);
    expect(onlyPaper / grid.length).toBeLessThan(0.05);
    expect(paperRegion(seamLines('classic', size, dir, 2), base, size)).toBeNull();
  });
});

describe('seamLines', () => {
  it('is deterministic per seed, and random templates change with it', () => {
    for (const t of FLAG_TEMPLATES) {
      expect(seamLines(t.id, size, '/', 4)).toEqual(seamLines(t.id, size, '/', 4));
      if (t.randomized && t.id !== 'glitch') expect(seamLines(t.id, size, '/', 4)).not.toEqual(seamLines(t.id, size, '/', 5));
    }
  });
  it('scales with the canvas', () => {
    const small = seamLines('torn', canvasSize('rect', 900), '/', 6);
    const big = seamLines('torn', canvasSize('rect', 2400), '/', 6);
    const k = 2400 / 900;
    // Same relative shape: compare the middle sample.
    const mid = (pts: Pt[]) => pts[Math.floor(pts.length / 2)];
    expect(mid(big.a).x).toBeCloseTo(mid(small.a).x * k, 0);
  });
});

describe('stitchMarks', () => {
  it('places cross stitches inside the canvas, two lines each', () => {
    const st = stitchMarks(size, '|');
    expect(st.length).toBeGreaterThanOrEqual(4);
    expect(st.length % 2).toBe(0);
    expect(st.every(s => [s.from, s.to].every(p => p.x > 0 && p.x < size.w && p.y > 0 && p.y < size.h))).toBe(true);
  });
});

describe('glitchFx', () => {
  it('is deterministic and within the canvas height', () => {
    const fx = glitchFx(size, 9);
    expect(fx).toEqual(glitchFx(size, 9));
    expect(fx.shifts.every(s => s.y >= 0 && s.y <= size.h)).toBe(true);
  });
});
