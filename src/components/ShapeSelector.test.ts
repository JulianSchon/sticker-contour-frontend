import { describe, it, expect } from 'vitest';
import { SHAPE_NUDGE_STEP, clampShapeOffset, formatShapeOffset } from './ShapeSelector';

describe('shape nudge', () => {
  it('moves 0.2 % per click', () => {
    expect(SHAPE_NUDGE_STEP).toBe(0.2);
  });
  it('does not drift after many clicks', () => {
    let v = 0;
    for (let i = 0; i < 3; i++) v = clampShapeOffset(v + SHAPE_NUDGE_STEP);
    expect(v).toBe(0.6);
    for (let i = 0; i < 7; i++) v = clampShapeOffset(v - SHAPE_NUDGE_STEP);
    expect(v).toBe(-0.8);
  });
  it('clamps to ±50 %', () => {
    expect(clampShapeOffset(50.1)).toBe(50);
    expect(clampShapeOffset(-73)).toBe(-50);
  });
  it('formats with a sign and one decimal', () => {
    expect(formatShapeOffset(0.6)).toBe('+0.6%');
    expect(formatShapeOffset(-1)).toBe('-1.0%');
    expect(formatShapeOffset(0)).toBe('0.0%');
  });
});
