import { it, expect } from 'vitest';
import { coverRect } from './flagComposer';

it('coverRect covers the destination and stays centred', () => {
  const r = coverRect({ w: 640, h: 480 }, { w: 1000, h: 1000 });
  expect(r.h).toBeCloseTo(1000);
  expect(r.w).toBeCloseTo(1333.33, 1);
  expect(r.x).toBeCloseTo(-166.67, 1);
  expect(r.y).toBeCloseTo(0);
});
